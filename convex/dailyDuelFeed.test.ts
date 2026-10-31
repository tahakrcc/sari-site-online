import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';
import type { FunctionReturnType } from 'convex/server';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';
import { dailyDuelFeedOrder } from '../shared/dailyDuels';
import type { Id } from './_generated/dataModel';

afterEach(() => vi.useRealTimers());

async function player(t: ReturnType<typeof convexTest>, name: string, level = 10) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${name}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId, role: 'player' as const, displayName: name, username: name, avatarInitials: name.slice(0, 2),
    city: 'İstanbul', balance: 1_000_000, xp: level >= 10 ? 2_700 : 0, level, levelTitle: 'Oyuncu', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

const car = (id: string) => ({ gameId: id, brand: 'Aurin', model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000, marketValue: 3_000_000, category: 'automobile' });


async function setupFeed(count: number) {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
  const t = convexTest(schema, modules); const voter = await player(t, 'feed-voter');
  const ids: Id<'dailyDuelMatches'>[] = [];
  for (let i = 0; i < count; i++) {
    const a = await player(t, `a-${i}`); const b = await player(t, `b-${i}`);
    ids.push(await t.run(ctx => ctx.db.insert('dailyDuelMatches', {
      dayKey: '2026-10-08', pairKey: [a.playerId,b.playerId].sort().join(':'),
      playerAId: a.playerId, playerBId: b.playerId, vehicleA: car(`a-${i}`), vehicleB: car(`b-${i}`),
      voteCountA: 0, voteCountB: 0, status: 'open', closesAt: Date.now()+100000,
      createdAt: Date.now()+i,
    })));
  }
  return { t, voter, ids };
}

async function allPages(client: Awaited<ReturnType<typeof setupFeed>>['voter']['client'], mode: 'voted' | 'unvoted') {
  let cursor: string | null = null;
  const rows = [];
  for (let i = 0; i < 20; i++) {
    const result: FunctionReturnType<typeof api.dailyDuels.feedPaged> = await client.query(api.dailyDuels.feedPaged, { now: Date.now(), mode, paginationOpts: { cursor, numItems: 20 } });
    rows.push(...result.page);
    if (result.isDone) return rows;
    cursor = result.continueCursor;
  }
  throw new Error('Feed did not terminate');
}

describe('paginated voting feed', () => {
  it.each([21, 65])('reaches every one of %i matches without duplicates', async count => {
    const { voter, ids } = await setupFeed(count);
    const rows = await allPages(voter.client, 'unvoted');
    expect(new Set(rows.map(row => row.id))).toEqual(new Set(ids));
    expect(rows).toHaveLength(count);
  });

  it('continues through empty voted pages and keeps voted results in their own view', async () => {
    const { t, voter, ids } = await setupFeed(65);
    const ordered = dailyDuelFeedOrder(String(voter.playerId), '2026-10-08') === 'asc' ? ids : [...ids].reverse();
    await t.run(async ctx => {
      for (const matchId of ordered.slice(0,61)) {
        await ctx.db.insert('dailyDuelVotes', { dayKey: '2026-10-08', matchId, voterId: voter.playerId, choice: 'a', rewarded: false, createdAt: Date.now() });
        await ctx.db.patch(matchId, { voteCountA: 1 });
      }
      await ctx.db.patch(ordered[0], { status: 'finalized', finalizedAt: Date.now() });
    });
    const first = await voter.client.query(api.dailyDuels.feedPaged, { now: Date.now(), mode: 'unvoted', paginationOpts: { cursor: null, numItems: 20 } });
    expect(first.page).toHaveLength(0); expect(first.isDone).toBe(false);
    const available = await allPages(voter.client, 'unvoted');
    expect(available.map(row => row.id)).toEqual(ordered.slice(61));
    const voted = await allPages(voter.client, 'voted');
    expect(voted).toHaveLength(61);
    expect(voted.every(row => row.myChoice !== undefined)).toBe(true);
    expect(voted.find(row => row.id === ordered[0])?.status).toBe('finalized');
    vi.setSystemTime(new Date('2026-10-08T19:05:00Z'));
    expect(await allPages(voter.client, 'voted')).toHaveLength(61);
    expect(await allPages(voter.client, 'unvoted')).toHaveLength(0);
  });

  it('excludes own, blocked and expired duels and rejects unauthenticated access', async () => {
    const { t, voter, ids } = await setupFeed(4);
    await t.run(async ctx => {
      await ctx.db.patch(ids[0], { playerAId: voter.playerId });
      const blocked = (await ctx.db.get(ids[1]))!;
      await ctx.db.insert('playerBlocks', { blockerId: voter.playerId, blockedId: blocked.playerBId, createdAt: Date.now() });
      await ctx.db.patch(ids[2], { closesAt: Date.now()-1 });
    });
    expect((await allPages(voter.client, 'unvoted')).map(row => row.id)).toEqual([ids[3]]);
    await expect(t.query(api.dailyDuels.feedPaged, { now: Date.now(), mode: 'unvoted', paginationOpts: { cursor: null, numItems: 20 } })).rejects.toThrow();
  });

  it('moves a successful vote into voted results without allowing a second reward', async () => {
    const { t, voter, ids } = await setupFeed(2);
    await voter.client.mutation(api.dailyDuels.vote, { matchId: ids[0], displayedChoice: 'a' });
    expect((await allPages(voter.client, 'unvoted')).map(row => row.id)).toEqual([ids[1]]);
    expect(await allPages(voter.client, 'voted')).toMatchObject([{ id: ids[0], myChoice: 'a' }]);
    const before = await t.run(ctx => ctx.db.get(voter.playerId));
    await expect(voter.client.mutation(api.dailyDuels.vote, { matchId: ids[0], displayedChoice: 'b' })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.get(voter.playerId))).toEqual(before);
  });
});
