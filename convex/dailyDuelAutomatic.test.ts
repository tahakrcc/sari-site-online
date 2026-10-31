/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';

import schema from './schema';
import type { Id } from './_generated/dataModel';
import { withHistoryTriggers } from './functions';
import { duelGarage, randomDuelVehicle } from './lib/duelGarage';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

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

async function ownedCar(t: ReturnType<typeof convexTest>, playerId: string, id: string, value: number, brand = 'Aurin') {
  await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: id, brand, model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000,
    color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: value, lastSalePrice: value, rarity: 'common', category: 'automobile',
    ownerType: 'player', ownerId: playerId, ownerName: playerId, ownershipHistory: [], createdAt: Date.now(),
  }));
}


async function entryFor(t: TestConvex<typeof schema>, playerId: Id<'players'>) {
  return t.run(ctx => ctx.db.query('dailyDuelEntries').withIndex('by_player_day', q => q.eq('playerId', playerId)).order('desc').first());
}
function today() { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-07T10:00:00Z')); }

describe('automatic daily duel enrollment', () => {
  it('enrolls without a selection window, keeps one car and cannot reroll through the legacy endpoint', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'single');
    await ownedCar(t, p.playerId, 'only', 100);
    await Promise.all(Array.from({ length: 3 }, () => p.client.mutation(api.dailyDuels.ensureDailyEntry, {})));
    expect(await t.run(ctx => ctx.db.query('dailyDuelEntries').collect())).toHaveLength(1);
    await p.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'forged-car' });
    expect((await entryFor(t, p.playerId))?.vehicleGameId).toBe('only');
    vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
    await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    expect((await entryFor(t, p.playerId))?.vehicleGameId).toBe('only');
    expect(await t.run(ctx => ctx.db.query('dailyDuelEntries').collect())).toHaveLength(2);
  });

  it('leaves carless and low-level players out without granting participation money', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'empty');
    await expect(p.client.mutation(api.dailyDuels.ensureDailyEntry, {})).resolves.toMatchObject({ eligible: false });
    expect(await entryFor(t, p.playerId)).toBeNull();
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_000_000 });
    expect(await p.client.query(api.dailyDuels.dashboard, { now: Date.now() })).toMatchObject({ paidVotesRemaining: 5, vehicles: [], garageReady: true });
    const low = await player(t, 'low', 1); await ownedCar(t, low.playerId, 'low-car', 100);
    expect(await low.client.mutation(api.dailyDuels.ensureDailyEntry, {})).toMatchObject({ eligible: false });
  });

  it('prefers another model next day, and another physical car when every model is the same', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'rotate');
    await ownedCar(t, p.playerId, 'a', 100); await ownedCar(t, p.playerId, 'b', 100);
    await p.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    const first = (await entryFor(t, p.playerId))!.vehicleGameId;
    vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
    await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    expect((await entryFor(t, p.playerId))!.vehicleGameId).not.toBe(first);
    await t.run(async ctx => {
      const row = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first)).unique())!;
      await withHistoryTriggers(ctx).db.patch(row._id, { model: 'Different' });
    });
    vi.setSystemTime(new Date('2026-10-09T10:00:00Z'));
    await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    expect((await entryFor(t, p.playerId))!.vehicleGameId).toBe(first);
  });

  it('initializes beyond the first 100 cars in bounded resumable batches and excludes unusable cars', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'large');
    for (let i = 0; i < 131; i++) await ownedCar(t, p.playerId, `car-${String(i).padStart(3, '0')}`, 100);
    await t.run(async ctx => {
      const rows = await ctx.db.query('vehicles').collect();
      for (const row of rows.slice(0, 130)) await ctx.db.patch(row._id, { availability: { partsOnly: true, hasUnrepairedDamage: false, hasScrapHistory: false, updatedAt: Date.now() } });
    });
    expect(await p.client.mutation(api.dailyDuels.ensureDailyEntry, {})).toMatchObject({ reason: 'Garajın hazırlanıyor.' });
    expect(await entryFor(t, p.playerId)).toBeNull();
    for (let i = 0; i < 6; i++) await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    expect((await entryFor(t, p.playerId))!.vehicleGameId).toBe('car-130');
    const dashboard = await p.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(dashboard.vehicles.map(v => v.gameId)).toEqual(['car-130']);
    expect(await t.run(ctx => duelGarage.count(ctx, { namespace: `duel-garage:${p.playerId}` }))).toBe(1);
  });

  it('keeps the rank index in sync on ownership, eligibility and deletion; rolls back failed writes', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'seller'); const buyer = await player(t, 'buyer');
    await ownedCar(t, p.playerId, 'moving', 100); await p.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    const id = await t.run(async ctx => (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'moving')).unique())!._id);
    const count = (owner: string) => t.run(ctx => duelGarage.count(ctx, { namespace: `duel-garage:${owner}` }));
    await expect(t.run(async ctx => { await withHistoryTriggers(ctx).db.patch(id, { ownerId: buyer.playerId }); throw new Error('rollback'); })).rejects.toThrow('rollback');
    expect(await count(p.playerId)).toBe(1); expect(await count(buyer.playerId)).toBe(0);
    await t.run(ctx => withHistoryTriggers(ctx).db.patch(id, { ownerId: buyer.playerId }));
    expect(await count(p.playerId)).toBe(0); expect(await count(buyer.playerId)).toBe(1);
    await t.run(ctx => withHistoryTriggers(ctx).db.patch(id, { availability: { partsOnly: true, hasUnrepairedDamage: false, hasScrapHistory: false, updatedAt: Date.now() } }));
    expect(await count(buyer.playerId)).toBe(0);
    await t.run(ctx => withHistoryTriggers(ctx).db.patch(id, { availability: undefined }));
    expect(await count(buyer.playerId)).toBe(1);
    await t.run(ctx => withHistoryTriggers(ctx).db.delete(id));
    expect(await count(buyer.playerId)).toBe(0);
  });

  it('enrolls enabled profiles through the daily sweep while offline, without reroll on disable/enable', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'offline');
    await ownedCar(t, p.playerId, 'daily', 100); await p.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    const first = await entryFor(t, p.playerId);
    await p.client.mutation(api.dailyDuels.setParticipation, { enabled: false });
    await p.client.mutation(api.dailyDuels.setParticipation, { enabled: true });
    expect(await entryFor(t, p.playerId)).toEqual(first);
    vi.setSystemTime(new Date('2026-10-07T19:05:00Z'));
    await t.mutation(internal.dailyDuels.prepareAutomaticEntries, {});
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    expect((await entryFor(t, p.playerId))?.dayKey).toBe('2026-10-08');
    await p.client.mutation(api.dailyDuels.setParticipation, { enabled: false });
    vi.setSystemTime(new Date('2026-10-08T19:05:00Z'));
    await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    expect((await entryFor(t, p.playerId))?.dayKey).toBe('2026-10-08');
  });
  it('replaces a sold selection before matching and preserves the matched snapshot after a sale', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'replace'); const other = await player(t, 'opponent'); const buyer = await player(t, 'sale-buyer');
    await ownedCar(t, p.playerId, 'a', 100); await ownedCar(t, p.playerId, 'b', 100);
    await ownedCar(t, other.playerId, 'rival', 100, 'BMV');
    await p.client.mutation(api.dailyDuels.ensureDailyEntry, {}); await other.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    const first = (await entryFor(t, p.playerId))!;
    await t.run(ctx => ctx.db.patch(first._id, { matchingCursor: 'obsolete-cursor-after-sale' }));
    await t.run(async ctx => {
      const sold = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first.vehicleGameId)).unique())!;
      await withHistoryTriggers(ctx).db.patch(sold._id, { ownerId: buyer.playerId });
    });
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    const replaced = (await entryFor(t, p.playerId))!;
    expect(replaced.status).toBe('matched'); expect(replaced.automaticReplacementUsed).toBe(true);
    expect(replaced.vehicleGameId).not.toBe(first.vehicleGameId);
    const before = await p.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    await t.run(async ctx => {
      const sold = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', replaced.vehicleGameId)).unique())!;
      await withHistoryTriggers(ctx).db.patch(sold._id, { ownerId: buyer.playerId });
    });
    const after = await p.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(after.ownMatch).toEqual(before.ownMatch); expect(after.vehicles[0].gameId).toBe(replaced.vehicleGameId);
  });

  it('does not pay a bye reward when the only car was sold or participation is disabled', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'invalid');
    await ownedCar(t, p.playerId, 'sold', 100); await p.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    await t.run(async ctx => {
      const row = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'sold')).unique())!;
      await withHistoryTriggers(ctx).db.delete(row._id);
    });
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    expect((await entryFor(t, p.playerId))?.status).toBe('bye');
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_000_000, xp: 2700 });
    const disabled = await player(t, 'disabled'); await ownedCar(t, disabled.playerId, 'disabled-car', 100);
    await disabled.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    await disabled.client.mutation(api.dailyDuels.setParticipation, { enabled: false });
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    expect(await t.run(ctx => ctx.db.get(disabled.playerId))).toMatchObject({ balance: 1_000_000, xp: 2700 });
  });

  it('selects any rank in a large ready garage and auto-enrolls after a first car purchase', async () => {
    today(); const t = convexTest(schema, modules); const p = await player(t, 'ranks');
    for (let i = 0; i < 120; i++) await ownedCar(t, p.playerId, `rank-${String(i).padStart(3, '0')}`, 100);
    await p.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    for (let i = 0; i < 5; i++) await t.mutation(internal.dailyDuels.ensureAutomaticEntry, { playerId: p.playerId });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    expect((await t.run(ctx => randomDuelVehicle(ctx, p.playerId)))?.gameId).toBe('rank-000');
    random.mockReturnValue(0.999999);
    expect((await t.run(ctx => randomDuelVehicle(ctx, p.playerId)))?.gameId).toBe('rank-119');
    random.mockRestore();
    const empty = await player(t, 'first-purchase'); await empty.client.mutation(api.dailyDuels.ensureDailyEntry, {});
    await t.run(async ctx => {
      const row = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'rank-119')).unique())!;
      await withHistoryTriggers(ctx).db.patch(row._id, { ownerId: empty.playerId });
    });
    await vi.advanceTimersByTimeAsync(1); await t.finishInProgressScheduledFunctions();
    expect((await entryFor(t, empty.playerId))?.vehicleGameId).toBe('rank-119');
  });

});
