import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import schema from './schema';
import { internal } from './_generated/api';
import { modules } from './test.setup';
import type { Doc, Id } from './_generated/dataModel';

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


const closedAccounts: [string, Partial<Doc<'players'>>][] = [
  ['deleted', { accountStatus: 'deleted' }],
  ['pending', { accountStatus: 'deletion_pending' }],
  ['requested', { deletionRequestedAt: 1 }],
  ['banned', { banPermanent: true }],
  ['temporary-ban', { bannedUntil: Date.parse('2026-10-10T00:00:00Z') }],
];

describe('duel account lifecycle', () => {
  it.each(closedAccounts)('does not reward or notify %s, and settles the active opponent once', async (_name, patch) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-08T20:00:00Z'));
    const t = convexTest(schema, modules);
    const a = await player(t, 'closed'); const b = await player(t, 'active');
    const matchId = await t.run(async ctx => {
      await ctx.db.patch(a.playerId, { ...patch, balance: 0 });
      return ctx.db.insert('dailyDuelMatches', {
        dayKey: '2026-10-08', pairKey: 'pair', playerAId: a.playerId, playerBId: b.playerId,
        vehicleA: car('a'), vehicleB: car('b'), voteCountA: 4, voteCountB: 0,
        status: 'open', closesAt: Date.now() - 1, createdAt: Date.now() - 1000,
      });
    });
    await t.mutation(internal.dailyDuels.finalizeMatch, { matchId });
    expect(await t.run(ctx => ctx.db.get(a.playerId))).toMatchObject({ balance: 0, xp: 2700 });
    const active = await t.run(ctx => ctx.db.get(b.playerId));
    expect(active!.balance).toBeGreaterThan(1_000_000);
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', a.playerId)).collect())).toHaveLength(0);
    expect(await t.mutation(internal.dailyDuels.finalizeMatch, { matchId })).toBe(false);
    expect(await t.run(ctx => ctx.db.get(b.playerId))).toEqual(active);
  });

  it.each(closedAccounts)('does not give a bye reward or priority to %s', async (_name, patch) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-08T20:00:00Z'));
    const t = convexTest(schema, modules); const owner = await player(t, 'bye');
    await t.run(async ctx => {
      await ctx.db.patch(owner.playerId, { ...patch, balance: 0 });
      await ctx.db.insert('dailyDuelProfiles', { playerId: owner.playerId, enabled: true, nextMatchPriority: 0, updatedAt: Date.now() });
      await ctx.db.insert('dailyDuelEntries', { dayKey: '2026-10-08', playerId: owner.playerId, vehicleGameId: 'car', category: 'automobile', marketValue: 1, playerLevel: 10, priority: 0, status: 'waiting', createdAt: Date.now() });
    });
    await t.mutation(internal.dailyDuels.finalizeDue, {});
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toMatchObject({ balance: 0, xp: 2700 });
    expect(await t.run(ctx => ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', owner.playerId)).unique())).toMatchObject({ nextMatchPriority: 0 });
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', owner.playerId)).collect())).toHaveLength(0);
  });

  it('awards a recovered player a bye only once after their temporary ban expires', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-08T20:00:00Z'));
    const t = convexTest(schema, modules); const owner = await player(t, 'recovered');
    await ownedCar(t, owner.playerId, 'car', 1);
    await t.run(async ctx => {
      await ctx.db.patch(owner.playerId, { bannedUntil: Date.now() - 1 });
      await ctx.db.insert('dailyDuelProfiles', { playerId: owner.playerId, enabled: true, nextMatchPriority: 0, updatedAt: 1 });
      await ctx.db.insert('dailyDuelEntries', { dayKey: '2026-10-08', playerId: owner.playerId, vehicleGameId: 'car', category: 'automobile', marketValue: 1, playerLevel: 10, priority: 0, status: 'waiting', createdAt: 1 });
    });
    await t.mutation(internal.dailyDuels.finalizeDue, {});
    const rewarded = await t.run(ctx => ctx.db.get(owner.playerId));
    expect(rewarded!.balance).toBeGreaterThan(1_000_000);
    await t.mutation(internal.dailyDuels.finalizeDue, {});
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toEqual(rewarded);
    expect(await t.run(ctx => ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', owner.playerId)).unique())).toMatchObject({ nextMatchPriority: 1 });
  });

  it('deletes personal duel data in bounded batches while preserving shared match history', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-08T20:00:00Z'));
    const t = convexTest(schema, modules); const owner = await player(t, 'retiring'); const other = await player(t, 'opponent');
    const { jobId, matchId } = await t.run(async ctx => {
      const p = (await ctx.db.get(owner.playerId))!;
      await ctx.db.patch(p._id, { accountStatus: 'deletion_pending', deletionRequestedAt: 1 });
      const jobId = await ctx.db.insert('accountDeletionJobs', { userId: p.userId, playerId: p._id, status: 'running', phase: 'duelProfiles', createdAt: 1, updatedAt: 1 });
      await ctx.db.insert('dailyDuelProfiles', { playerId: p._id, enabled: true, nextMatchPriority: 0, updatedAt: 1 });
      const matchId = await ctx.db.insert('dailyDuelMatches', { dayKey: '2026-10-08', pairKey: 'pair', playerAId: p._id, playerBId: other.playerId, vehicleA: car('a'), vehicleB: car('b'), voteCountA: 0, voteCountB: 0, status: 'open', closesAt: Date.now()-1, createdAt: 1 });
      for (let i = 0; i < 55; i++) {
        const dayKey = `history-${i}`;
        await ctx.db.insert('dailyDuelEntries', { dayKey, playerId: p._id, vehicleGameId: 'car', category: 'automobile', marketValue: 1, playerLevel: 10, priority: 0, status: i % 2 ? 'waiting' : 'matched', matchId, createdAt: i });
        await ctx.db.insert('dailyDuelVotes', { dayKey, voterId: p._id, matchId, choice: 'a', rewarded: false, createdAt: i });
        await ctx.db.insert('dailyDuelVoteProgress', { dayKey, playerId: p._id, totalVoteCount: 1, rewardedVoteCount: 0, updatedAt: i });
      }
      return { jobId, matchId };
    });
    for (let i = 0; i < 8; i++) await t.mutation(internal.players.processAccountDeletion, { jobId });
    for (const table of ['dailyDuelProfiles', 'dailyDuelEntries', 'dailyDuelVotes', 'dailyDuelVoteProgress'] as const) {
      expect(await t.run(ctx => ctx.db.query(table).collect())).toHaveLength(0);
    }
    expect(await t.run(ctx => ctx.db.get(matchId))).not.toBeNull();
    await t.mutation(internal.dailyDuels.finalizeMatch, { matchId });
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toMatchObject({ balance: 1_000_000, xp: 2700 });
    expect((await t.run(ctx => ctx.db.get(other.playerId)))!.balance).toBeGreaterThan(1_000_000);
    for (let i = 0; i < 100; i++) {
      if (await t.mutation(internal.players.processAccountDeletion, { jobId })) break;
    }
    expect(await t.run(ctx => ctx.db.get(jobId))).toMatchObject({ status: 'completed' });
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toMatchObject({ accountStatus: 'deleted', balance: 0, displayName: 'Hesap kaldırıldı' });
    expect(await t.mutation(internal.dailyDuels.finalizeMatch, { matchId })).toBe(false);
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toMatchObject({ balance: 0 });
  });
});
