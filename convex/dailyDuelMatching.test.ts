import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import type { Id } from './_generated/dataModel';
import * as blocks from './lib/blocks';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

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

async function ownedCar(t: ReturnType<typeof convexTest>, playerId: Id<'players'>, id: string, value: number, brand = 'Aurin') {
  await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: id, brand, model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000,
    color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: value, lastSalePrice: value, rarity: 'common', category: 'automobile',
    ownerType: 'player', ownerId: playerId, ownerName: playerId, ownershipHistory: [], createdAt: Date.now(),
  }));
}


async function pool(size: number, lastBrand = 'BMV') {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-07T19:10:00Z'));
  const t = convexTest(schema, modules);
  const participants: Awaited<ReturnType<typeof player>>[] = [];
  for (let i = 0; i < size; i++) {
    const p = await player(t, `player-${i}`); participants.push(p);
    await ownedCar(t, p.playerId, `car-${i}`, 3_000_000, i === size - 1 ? lastBrand : 'Aurin');
    await p.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: `car-${i}` });
  }
  vi.setSystemTime(new Date('2026-10-07T21:05:00Z'));
  return { t, participants };
}

async function entryFor(t: Awaited<ReturnType<typeof pool>>['t'], playerId: Id<'players'>) {
  return t.run(ctx => ctx.db.query('dailyDuelEntries').withIndex('by_day_player', q => q.eq('dayKey', '2026-10-08').eq('playerId', playerId)).unique());
}

describe('paginated daily duel matching', () => {
  it('avoids block lookups for brand-incompatible candidates across a 61-player pool', async () => {
    const { t } = await pool(61, 'Aurin');
    const blockChecks = vi.spyOn(blocks, 'arePlayersBlocked');
    let calls = 0;
    for (; calls < 250; calls++) {
      if ((await t.mutation(internal.dailyDuels.matchDailyEntries, {})).isDone) { calls++; break; }
    }
    expect(calls).toBe(183); // Three bounded pages for each of 61 participants.
    expect(await t.run(ctx => ctx.db.query('dailyDuelEntries').withIndex('by_day_status', q => q.eq('dayKey', '2026-10-08').eq('status', 'waiting')).collect())).toHaveLength(0);
    expect(blockChecks.mock.calls.length).toBe(0);
  });
  it.each([31, 61])('reaches candidate %i, persists progress and does not duplicate a match on retry', async size => {
    const { t, participants } = await pool(size);
    const first = participants[0];
    for (let page = 0; page < Math.ceil(size / 30) - 1; page++) {
      const result = await t.mutation(internal.dailyDuels.matchDailyEntries, {});
      expect(result).toMatchObject({ processed: 1, matched: 0, isDone: false });
      expect(await entryFor(t, first.playerId)).toMatchObject({ status: 'waiting', matchingCursor: expect.any(String) });
    }
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    const firstEntry = (await entryFor(t, first.playerId))!;
    expect(firstEntry.status).toBe('matched');
    expect(firstEntry.matchingCursor).toBeUndefined();
    expect((await entryFor(t, participants[size - 1].playerId))!.matchId).toBe(firstEntry.matchId);
    // Both scheduled continuation and cron recovery use the persisted cursor.
    for (let i = 0; i < size * 4; i++) {
      if ((await t.mutation(internal.dailyDuels.matchDailyEntries, {})).isDone) break;
    }
    expect(await t.run(ctx => ctx.db.query('dailyDuelEntries').withIndex('by_day_status', q => q.eq('dayKey', '2026-10-08').eq('status', 'waiting')).collect())).toHaveLength(0);
    expect(await t.run(ctx => ctx.db.query('dailyDuelMatches').collect())).toHaveLength(1);
    expect(await t.mutation(internal.dailyDuels.matchDailyEntries, {})).toMatchObject({ processed: 0, matched: 0, isDone: true });
  });

  it('gives a bye only after exhausting all pages when no brand-compatible opponent exists', async () => {
    const { t, participants } = await pool(61, 'Aurin');
    for (let i = 0; i < 2; i++) {
      await t.mutation(internal.dailyDuels.matchDailyEntries, {});
      expect((await entryFor(t, participants[0].playerId))!.status).toBe('waiting');
    }
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    expect((await entryFor(t, participants[0].playerId))!.status).toBe('bye');
    expect(await t.run(ctx => ctx.db.query('dailyDuelMatches').collect())).toHaveLength(0);
  });

  it.each(['blocked', 'sold', 'banned', 'recent'] as const)('rechecks %s opponent after continuation', async reason => {
    const { t, participants } = await pool(31);
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    await t.run(async ctx => {
      const a = participants[0].playerId; const b = participants[30].playerId;
      if (reason === 'blocked') await ctx.db.insert('playerBlocks', { blockerId: a, blockedId: b, createdAt: Date.now() });
      if (reason === 'banned') await ctx.db.patch(b, { banPermanent: true });
      if (reason === 'sold') {
        const vehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'car-30')).unique())!;
        await ctx.db.patch(vehicle._id, { ownerId: a });
      }
      if (reason === 'recent') await ctx.db.insert('dailyDuelMatches', {
        dayKey: '2026-10-07', pairKey: [a, b].sort().join(':'), playerAId: a, playerBId: b,
        vehicleA: car('old-a'), vehicleB: car('old-b'), voteCountA: 0, voteCountB: 0,
        status: 'finalized', finalizedAt: Date.now()-1, closesAt: Date.now()-1, createdAt: Date.now()-1000,
      });
    });
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    expect((await entryFor(t, participants[0].playerId))!.status).toBe('bye');
    expect(await t.run(ctx => ctx.db.query('dailyDuelMatches').withIndex('by_day_status', q => q.eq('dayKey', '2026-10-08').eq('status', 'open')).collect())).toHaveLength(0);
  });
});
