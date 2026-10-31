import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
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

async function ownedCar(t: ReturnType<typeof convexTest>, playerId: Id<'players'>, id: string, value: number, brand = 'Aurin') {
  await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: id, brand, model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000,
    color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: value, lastSalePrice: value, rarity: 'common', category: 'automobile',
    ownerType: 'player', ownerId: playerId, ownerName: playerId, ownershipHistory: [], createdAt: Date.now(),
  }));
}

// Stabilization regressions assert the desired behavior fixed in steps 3–5.
describe('daily duel stabilization regressions', () => {
  it('does not give an early bye when a valid opponent is beyond the first 30 candidates', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T19:10:00Z'));
    const t = convexTest(schema, modules);
    const people: Awaited<ReturnType<typeof player>>[] = [];
    for (let index = 0; index < 31; index++) {
      const participant = await player(t, `candidate-${index}`);
      people.push(participant);
      await ownedCar(t, participant.playerId, `car-${index}`, 3_000_000, index < 30 ? 'Aurin' : 'BMV');
      await participant.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: `car-${index}` });
    }
    vi.setSystemTime(new Date('2026-10-07T21:05:00Z'));
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    const entry = await t.run(ctx => ctx.db.query('dailyDuelEntries')
      .withIndex('by_day_player', q => q.eq('dayKey', '2026-10-08').eq('playerId', people[0].playerId))
      .unique());
    expect(entry).not.toBeNull();
    // Waiting for a later scan is valid; declaring no opponent yet is not.
    expect(entry?.status).not.toBe('bye');
  });

  it('exposes an unvoted match after the first 20 matches have been voted on', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
    const t = convexTest(schema, modules);
    const voter = await player(t, 'feed-voter');
    const ids: Id<'dailyDuelMatches'>[] = [];
    for (let index = 0; index < 21; index++) {
      const a = await player(t, `left-${index}`);
      const b = await player(t, `right-${index}`);
      const id = await t.run(async ctx => {
        const matchId = await ctx.db.insert('dailyDuelMatches', {
          dayKey: '2026-10-08', pairKey: [a.playerId, b.playerId].sort().join(':'),
          playerAId: a.playerId, playerBId: b.playerId,
          vehicleA: car(`left-car-${index}`), vehicleB: { ...car(`right-car-${index}`), brand: 'BMV' },
          voteCountA: index < 20 ? 1 : 0, voteCountB: 0, status: 'open',
          closesAt: Date.now() + 100_000, createdAt: Date.now(),
        });
        if (index < 20) await ctx.db.insert('dailyDuelVotes', {
          dayKey: '2026-10-08', matchId, voterId: voter.playerId,
          choice: 'a', rewarded: index < 5, createdAt: Date.now(),
        });
        return matchId;
      });
      ids.push(id);
    }
    await t.run(ctx => ctx.db.insert('dailyDuelVoteProgress', {
      dayKey: '2026-10-08', playerId: voter.playerId,
      totalVoteCount: 20, rewardedVoteCount: 5, updatedAt: Date.now(),
    }));
    const dashboard = await voter.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(dashboard.feed.some(match => match.id === ids[20] && match.myChoice === undefined)).toBe(true);
  });

  it('does not credit a deleted player when their earlier duel is finalized', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-08T20:00:00Z'));
    const t = convexTest(schema, modules);
    const a = await player(t, 'deleted-player');
    const b = await player(t, 'active-player');
    const matchId = await t.run(async ctx => {
      await ctx.db.patch(a.playerId, { accountStatus: 'deleted', balance: 0 });
      return ctx.db.insert('dailyDuelMatches', {
        dayKey: '2026-10-08', pairKey: [a.playerId, b.playerId].sort().join(':'),
        playerAId: a.playerId, playerBId: b.playerId,
        vehicleA: car('deleted-car'), vehicleB: { ...car('active-car'), brand: 'BMV' },
        voteCountA: 4, voteCountB: 0, status: 'open',
        closesAt: Date.now() - 1, createdAt: Date.now() - 1_000,
      });
    });
    await t.mutation(internal.dailyDuels.finalizeMatch, { matchId });
    const deletedPlayer = await t.run(ctx => ctx.db.get(a.playerId));
    expect(deletedPlayer?.balance).toBe(0);
  });
});
