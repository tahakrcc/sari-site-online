/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaults } from './emergencyListings';
const modules = import.meta.glob('./**/*.*s');
afterEach(() => vi.useRealTimers());
async function setup() {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const users = [];
    for (const name of ['admin', 'buyer1', 'buyer2']) {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', { userId, username: name, displayName: name, avatarInitials: 'AA', avatarStyle: 'driver', unlockedAvatarStyles: ['driver'], city: 'İstanbul', balance: 10_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], tutorialVersion: 1, tutorialCompletedSteps: [], createdAt: Date.now(), role: name === 'admin' ? 'admin' : 'player' });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 86400_000 });
      if (name === 'admin') await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86400_000 });
      users.push({ userId, playerId, sessionId });
    }
    const modelId = await ctx.db.insert('vehicleCatalog', { brand: 'Tovaş', model: 'Şahin', model3d: 'test-model', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 1_000_000, yearsData: [{ year: 1998, marketValue: 800_000 }], createdAt: Date.now() });
    return { users, modelId };
  });
  const clients = ids.users.map(u => t.withIdentity({ subject: `${u.userId}|${u.sessionId}` }));
  const draft = { modelId: ids.modelId, year: 1998, mileage: 123000, price: 500000, color: 'white', startsAt: Date.now(), endsAt: Date.now() + 300000, notifications: false, declaration: { bodyParts: { hood: 'original' }, damageRecordClaim: 0, airbagClaim: 'original', description: 'Boyasız ve temiz.' }, condition: { enginePercent: 61, transmissionPercent: 52, bodyPercent: 64, overallPercent: 59, paintedParts: ['hood'], replacedParts: ['trunk'], damageRecord: 65000, airbagStatus: 'repaired' as const, mileageVerified: false } };
  return { t, ids, admin: clients[0], a: clients[1], b: clients[2], draft };
}
describe('Acil Satılık', () => {
  it('separates declaration, blocks inspection/offers and reveals condition only to the owner after purchase', async () => {
    const { t, admin, a, b, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    expect(await t.run(ctx => ctx.db.query('adminActions').collect())).toHaveLength(1);
    const feed = await a.query(api.emergencyListings.active, {});
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ kind: 'emergency', conditionSource: 'seller', price: draft.price, sellerDeclaration: draft.declaration });
    expect(JSON.stringify(feed)).not.toContain('enginePercent');
    for (const endpoint of [api.listings.get, api.listings.getAny]) {
      const detail = await a.query(endpoint, { gameId: id });
      expect(detail).toMatchObject({ sellerDeclaration: draft.declaration, conditionSource: 'seller' });
      expect(JSON.stringify(detail)).not.toContain('enginePercent');
    }
    expect(await a.query(api.emergencyListings.actualCondition, { listingGameId: id })).toBeNull();
    expect(await a.query(api.inspections.sharedForListing, { listingGameId: id })).toBeNull();
    await expect(a.mutation(api.inspections.runInspection, { listingGameId: id })).rejects.toThrow('ekspertiz');
    await expect(a.mutation(api.offers.submit, { listingGameId: id, amount: 1 })).rejects.toThrow('pazarlık');
    await a.mutation(api.purchases.purchaseListing, { listingGameId: id });
    expect(await a.query(api.emergencyListings.actualCondition, { listingGameId: id })).toMatchObject(draft.condition);
    expect(await b.query(api.emergencyListings.actualCondition, { listingGameId: id })).toBeNull();
    const sold = (await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique()))!;
    vi.setSystemTime(draft.endsAt);
    await t.mutation(internal.emergencyListings.expire, { listingId: sold._id });
    expect(await a.query(api.emergencyListings.actualCondition, { listingGameId: id })).toMatchObject(draft.condition);
    expect(await a.query(api.emergencyListings.active, {})).toEqual([]);
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(1);
  });
  it('allows only one buyer and one settlement when purchase requests overlap', async () => {
    const { t, ids, admin, a, b, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    const results = await Promise.allSettled([a.mutation(api.purchases.purchaseListing, { listingGameId: id }), b.mutation(api.purchases.purchaseListing, { listingGameId: id })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    const state = await t.run(async ctx => ({ transactions: await ctx.db.query('transactions').collect(), vehicles: await ctx.db.query('vehicles').collect(), players: await Promise.all(ids.users.slice(1).map(u => ctx.db.get(u.playerId))) }));
    expect(state.transactions).toHaveLength(1);
    const winner = state.vehicles[0].ownerId;
    expect(state.players.find(p => p!._id !== winner)!.balance).toBe(10_000_000);
    await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(1);
  });
  it('rejects expiration even if the scheduled closing task has not run', async () => {
    const { t, admin, a, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    vi.setSystemTime(draft.endsAt);
    expect(await a.query(api.emergencyListings.active, {})).toEqual([]);
    await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).rejects.toThrow('süresi');
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(0);
  });
  it('keeps future listings unavailable and publishes/expires idempotently', async () => {
    const { t, admin, a, draft } = await setup();
    const startsAt = draft.startsAt + 60000, endsAt = draft.endsAt + 60000;
    const id = await admin.mutation(api.emergencyListings.create, { ...draft, startsAt, endsAt });
    const row = (await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique()))!;
    expect(await a.query(api.emergencyListings.active, {})).toEqual([]);
    await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).rejects.toThrow();
    vi.setSystemTime(startsAt);
    await t.mutation(internal.emergencyListings.publish, { listingId: row._id, notifications: false });
    await t.mutation(internal.emergencyListings.publish, { listingId: row._id, notifications: false });
    expect(await a.query(api.emergencyListings.active, {})).toHaveLength(1);
    vi.setSystemTime(endsAt);
    await t.mutation(internal.emergencyListings.expire, { listingId: row._id });
    await t.mutation(internal.emergencyListings.expire, { listingId: row._id });
    expect(await a.query(api.emergencyListings.active, {})).toEqual([]);
  });
  it('rolls back all sale effects on insufficient balance', async () => {
    const { t, ids, admin, a, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    await t.run(ctx => ctx.db.patch(ids.users[1].playerId, { balance: 0 }));
    await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).rejects.toThrow('bakiye');
    expect(await a.query(api.emergencyListings.active, {})).toHaveLength(1);
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toEqual([]);
  });
  it('requires verified admin access and rejects invalid inputs without creating vehicles', async () => {
    const { t, admin, a, draft } = await setup();
    await expect(a.mutation(api.emergencyListings.create, draft)).rejects.toThrow();
    await expect(a.mutation(api.emergencyListings.saveSettings, { settings: defaults })).rejects.toThrow();
    await expect(admin.mutation(api.emergencyListings.create, { ...draft, endsAt: draft.startsAt })).rejects.toThrow();
    await expect(admin.mutation(api.emergencyListings.create, { ...draft, price: -1 })).rejects.toThrow();
    await expect(admin.mutation(api.emergencyListings.create, { ...draft, condition: { ...draft.condition, enginePercent: 101 } })).rejects.toThrow();
    await expect(admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, minIntervalMinutes: 90, maxIntervalMinutes: 20 } })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toEqual([]);
  });
  it('respects enablement, interval, daily cap, filters, discount and day rollover', async () => {
    const { t, admin } = await setup();
    await t.mutation(internal.migrations.initializeEmergencyListings.run, {});
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.query(api.emergencyListings.active, {})).toEqual([]);
    await admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, enabled: true, minIntervalMinutes: 1, maxIntervalMinutes: 1, dailyMaximum: 1, minDiscountPercent: 20, maxDiscountPercent: 20, declarationAccuracyPercent: 100 } });
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.query(api.emergencyListings.active, {})).toEqual([]);
    vi.setSystemTime(Date.now() + 60000);
    await Promise.all([t.mutation(internal.emergencyListings.tick, {}), t.mutation(internal.emergencyListings.tick, {})]);
    expect(await t.query(api.emergencyListings.active, {})).toHaveLength(1);
    expect((await t.query(api.emergencyListings.active, {}))[0].price).toBe(640000);
    vi.setSystemTime(Date.now() + 60000);
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(1);
    vi.setSystemTime(Date.now() + 86400_000);
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(2);
  });
  it('does not generate outside eligible value/brand filters and migration preserves settings', async () => {
    const { t, admin } = await setup();
    await admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, enabled: true, brand: 'Olmayan Marka', minIntervalMinutes: 1, maxIntervalMinutes: 1 } });
    await t.mutation(internal.migrations.initializeEmergencyListings.run, {});
    expect((await admin.query(api.emergencyListings.getSettings, {})).brand).toBe('Olmayan Marka');
    vi.setSystemTime(Date.now() + 60000);
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toEqual([]);
  });
  it('queues notifications and stops notification batches for expired listings', async () => {
    const { t, admin, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    const row = (await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique()))!;
    await t.mutation(internal.emergencyListings.notifyBatch, { listingId: row._id, cursor: null });
    expect(await t.run(ctx => ctx.db.query('notifications').collect())).toHaveLength(3);
    vi.setSystemTime(draft.endsAt);
    await t.mutation(internal.emergencyListings.notifyBatch, { listingId: row._id, cursor: null });
    expect(await t.run(ctx => ctx.db.query('notifications').collect())).toHaveLength(3);
  });

  it('tick süresi dolan aktif acil ilanı kapatır (aboneli akış veri değişimiyle düşürür)', async () => {
    const { t, admin, a, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    expect(await a.query(api.emergencyListings.active, {})).toHaveLength(1);

    // Bitiş süresini geç. DB satırı hâlâ 'active' (query içi Date.now() reaktif değil).
    vi.setSystemTime(draft.endsAt + 1_000);
    const stale = await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique());
    expect(stale?.status).toBe('active');
    expect(stale?.emergencyState).toBe('active');

    // Cron tick süpürmesi ilanı kapatır → veri değişimi aboneli `active`'i reaktif düşürür.
    await t.mutation(internal.emergencyListings.tick, {});
    const swept = await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique());
    expect(swept?.status).toBe('closed');
    expect(swept?.emergencyState).toBe('expired');
  });
});
