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
  it('separates declaration, permits paid quick inspection, blocks ordinary offers and reveals condition after purchase', async () => {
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
    await expect(a.mutation(api.inspections.beginInspection, { listingGameId: id })).rejects.toThrow('satıcının onayını');
    const threadId = await a.mutation(api.messaging.ensureThread, { otherPlayerId: 'system-market', listingGameId: id });
    await a.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_request', listingGameId: id });
    await admin.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_allowed', listingGameId: id });
    const request = await a.mutation(api.inspections.beginInspection, { listingGameId: id });
    expect(request.requestId).not.toBeNull();
    vi.setSystemTime(request.readyAt);
    await a.mutation(api.inspections.runInspection, { listingGameId: id, requestId: request.requestId! });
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
    if (winner === ids.users[1].playerId) {
      await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).resolves.toMatchObject({ price: draft.price });
    } else {
      await expect(a.mutation(api.purchases.purchaseListing, { listingGameId: id })).rejects.toThrow();
    }
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(1);
  });
  it('grants one personal negotiation attempt and settles only that buyer at the discounted price', async () => {
    const { t, admin, a, b, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, { ...draft, price: 600_000 });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const result = await a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'five' });
      expect(result).toMatchObject({ status: 'pending', accepted: false, price: 600_000, requestedDiscountPercent: 5 });
      expect(result.resolvesAt! - result.createdAt).toBe(4_000);
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toMatchObject({ status: 'pending' });
      await expect(a.mutation(api.emergencyListings.purchaseNegotiated, { listingGameId: id })).rejects.toThrow('indirimli');
      await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: result._id });
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toMatchObject({ status: 'pending' });
      await expect(a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'modest' })).rejects.toThrow('tek pazarlık');
      expect(await b.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toBeNull();
      await expect(b.mutation(api.emergencyListings.purchaseNegotiated, { listingGameId: id })).rejects.toThrow('indirimli');
      vi.setSystemTime(result.resolvesAt!);
      await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: result._id });
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toMatchObject({ status: 'accepted', accepted: true, price: 570_000 });
      const purchased = await a.mutation(api.emergencyListings.purchaseNegotiated, { listingGameId: id });
      expect(purchased.price).toBe(570_000);
      expect((await t.run(ctx => ctx.db.query('transactions').collect()))[0].price).toBe(570_000);
      await expect(a.mutation(api.emergencyListings.purchaseNegotiated, { listingGameId: id })).rejects.toThrow();
    } finally {
      random.mockRestore();
    }
  });
  it('uses longer varied waits for larger discounts and never accepts below the market floor', async () => {
    const { t, admin, a, b, draft } = await setup();
    const first = await admin.mutation(api.emergencyListings.create, { ...draft, price: 600_000 });
    const second = await admin.mutation(api.emergencyListings.create, { ...draft, price: 700_000 });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const ten = await a.mutation(api.emergencyListings.negotiate, { listingGameId: first, risk: 'ten' });
      const fifteen = await b.mutation(api.emergencyListings.negotiate, { listingGameId: second, risk: 'fifteen' });
      expect(ten.resolvesAt! - ten.createdAt).toBe(15_000);
      expect(fifteen.resolvesAt! - fifteen.createdAt).toBe(24_000);
      random.mockReturnValue(0);
      vi.setSystemTime(ten.resolvesAt!);
      await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: ten._id });
      // 600k less 10% is 540k, above the 520k floor.
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: first })).toMatchObject({ status: 'accepted', price: 540_000 });
      vi.setSystemTime(fifteen.resolvesAt!);
      await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: fifteen._id });
      expect(await b.query(api.emergencyListings.myNegotiation, { listingGameId: second })).toMatchObject({ status: 'accepted', price: 595_000 });
      const belowFloor = await admin.mutation(api.emergencyListings.create, { ...draft, price: 600_000, startsAt: Date.now(), endsAt: Date.now() + 60_000 });
      const third = await a.mutation(api.emergencyListings.negotiate, { listingGameId: belowFloor, risk: 'fifteen' });
      vi.setSystemTime(third.resolvesAt!);
      await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: third._id });
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: belowFloor })).toMatchObject({ status: 'rejected', price: 600_000 });
    } finally { random.mockRestore(); }
  });
  it('resolves the scheduled negotiation while the buyer is offline', async () => {
    const { t, admin, a, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, { ...draft, price: 600_000 });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const pending = await a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'five' });
      await t.run(async ctx => {
        const jobs = await ctx.db.system.query('_scheduled_functions').collect();
        expect(jobs.some(job => job.name === 'emergencyListings:resolveNegotiation' && job.args[0].negotiationId === pending._id)).toBe(true);
      });
      await vi.advanceTimersByTimeAsync(4_000);
      await t.finishInProgressScheduledFunctions();
      expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toMatchObject({ status: 'accepted', price: 570_000 });
    } finally { random.mockRestore(); }
  });
  it('keeps the installed app’s legacy immediate response contract', async () => {
    const { admin, a, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, { ...draft, price: 600_000 });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      expect(await a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'bold' }))
        .toMatchObject({ accepted: true, price: 558_000, requestedDiscountPercent: 7 });
    } finally { random.mockRestore(); }
  });
  it('rejects an attempt too close to expiry and resolves unavailable if sold while waiting', async () => {
    const { t, admin, a, b, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, { ...draft, endsAt: Date.now() + 20_000 });
    await expect(a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'fifteen' })).rejects.toThrow('yeterli süre');
    const pending = await a.mutation(api.emergencyListings.negotiate, { listingGameId: id, risk: 'five' });
    await b.mutation(api.purchases.purchaseListing, { listingGameId: id });
    vi.setSystemTime(pending.resolvesAt!);
    await t.mutation(internal.emergencyListings.resolveNegotiation, { negotiationId: pending._id });
    expect(await a.query(api.emergencyListings.myNegotiation, { listingGameId: id })).toMatchObject({ status: 'unavailable', accepted: false });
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
    await expect(admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, startTime: '10:00' } })).rejects.toThrow('birlikte');
    await expect(admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, startTime: '10:00', endTime: '10:00' } })).rejects.toThrow('farklı');
    await expect(admin.mutation(api.emergencyListings.saveSettings, { settings: { ...defaults, startTime: '25:00', endTime: '10:00' } })).rejects.toThrow('HH:MM');
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toEqual([]);
  });
  it('produces automatic listings only during the chosen Türkiye-time window', async () => {
    const { t, admin } = await setup();
    vi.setSystemTime(new Date('2026-10-05T06:58:00Z')); // 09:58 Türkiye
    await admin.mutation(api.emergencyListings.saveSettings, { settings: {
      ...defaults, enabled: true, startTime: '10:00', endTime: '10:30',
      minIntervalMinutes: 1, maxIntervalMinutes: 1, dailyMaximum: 3,
    } });
    vi.setSystemTime(new Date('2026-10-05T06:59:00Z'));
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(0);
    vi.setSystemTime(new Date('2026-10-05T07:00:00Z'));
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(1);
    vi.setSystemTime(new Date('2026-10-05T07:30:00Z'));
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(1);
    expect(await admin.query(api.emergencyListings.getSettings, {})).toMatchObject({ startTime: '10:00', endTime: '10:30', generatedToday: 1 });
  });
  it('supports a window crossing midnight without generating after its end', async () => {
    const { t, admin } = await setup();
    vi.setSystemTime(new Date('2026-10-05T18:58:00Z')); // 21:58 Türkiye
    await admin.mutation(api.emergencyListings.saveSettings, { settings: {
      ...defaults, enabled: true, startTime: '22:00', endTime: '02:00',
      minIntervalMinutes: 1, maxIntervalMinutes: 1, dailyMaximum: 3,
    } });
    vi.setSystemTime(new Date('2026-10-05T18:59:00Z'));
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(0);
    vi.setSystemTime(new Date('2026-10-05T19:00:00Z'));
    await t.mutation(internal.emergencyListings.tick, {});
    vi.setSystemTime(new Date('2026-10-05T22:59:00Z')); // 01:59 Türkiye
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(2);
    vi.setSystemTime(new Date('2026-10-05T23:00:00Z')); // 02:00 Türkiye
    await t.mutation(internal.emergencyListings.tick, {});
    expect(await t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(2);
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
  it('lists catalog choices for admins and generates only the selected model', async () => {
    const { t, admin, a } = await setup();
    const selectedId = await t.run(ctx => ctx.db.insert('vehicleCatalog', {
      brand: 'Tovaş', model: 'Kartal', model3d: 'test-kartal', category: 'automobile', bodyType: 'Station',
      defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 900_000,
      yearsData: [{ year: 1998, marketValue: 900_000 }], createdAt: Date.now(),
    }));
    const options = await admin.query(api.catalog.listSelectionPaged, { paginationOpts: { cursor: null, numItems: 20 } });
    expect(options.page.map(item => item.model)).toContain('Kartal');
    await expect(a.query(api.catalog.listSelectionPaged, { paginationOpts: { cursor: null, numItems: 20 } })).rejects.toThrow();
    await expect(admin.mutation(api.emergencyListings.saveSettings, { settings: {
      ...defaults, brand: 'Yanlış marka', modelId: selectedId,
    } })).rejects.toThrow('eşleşmiyor');
    await admin.mutation(api.emergencyListings.saveSettings, { settings: {
      ...defaults, enabled: true, brand: 'Tovaş', modelId: selectedId,
      minIntervalMinutes: 1, maxIntervalMinutes: 1, dailyMaximum: 1,
    } });
    expect(await admin.query(api.emergencyListings.getSettings, {})).toMatchObject({ brand: 'Tovaş', modelId: selectedId });
    vi.setSystemTime(Date.now() + 60_000);
    await t.mutation(internal.emergencyListings.tick, {});
    const listings = await t.run(ctx => ctx.db.query('listings').collect());
    expect(listings).toHaveLength(1);
    const vehicles = await t.run(ctx => ctx.db.query('vehicles').collect());
    expect(vehicles).toHaveLength(1);
    expect(vehicles[0].model).toBe('Kartal');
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
    vi.setSystemTime(draft.endsAt + 31_000);
    const stale = await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique());
    expect(stale?.status).toBe('active');
    expect(stale?.emergencyState).toBe('active');

    // Cron tick süpürmesi ilanı kapatır → veri değişimi aboneli `active`'i reaktif düşürür.
    await t.mutation(internal.emergencyListings.tick, {});
    const swept = await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique());
    expect(swept?.status).toBe('closed');
    expect(swept?.emergencyState).toBe('expired');
  });

  it('scheduled expiry gets a short window before the cron fallback closes the same listing', async () => {
    const { t, admin, draft } = await setup();
    const id = await admin.mutation(api.emergencyListings.create, draft);
    vi.setSystemTime(draft.endsAt + 1_000);
    await t.mutation(internal.emergencyListings.tick, {});
    const beforeScheduledJob = await t.run(ctx => ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', id)).unique());
    expect(beforeScheduledJob?.status).toBe('active');
    await t.mutation(internal.emergencyListings.expire, { listingId: beforeScheduledJob!._id });
    const afterScheduledJob = await t.run(ctx => ctx.db.get(beforeScheduledJob!._id));
    expect(afterScheduledJob).toMatchObject({ status: 'closed', emergencyState: 'expired' });
  });

  it('ilk 200 aktif ilanın arkasındaki süresi dolmuş ilanları da tüm gruplar bitene kadar kapatır', async () => {
    const { t } = await setup();
    const now = Date.now();
    const expiredIds = await t.run(async ctx => {
      const ids = [];
      const base = {
        kind: 'emergency' as const, emergencyState: 'active' as const,
        brand: 'Tovaş', model: 'Şahin', trim: 'Standart', year: 1998, mileage: 1,
        price: 500_000, location: 'İstanbul', sellerType: 'system' as const,
        sellerId: 'system-market', sellerName: 'Sistem', sellerRating: 5,
        status: 'active' as const, fuel: 'Benzin', transmission: 'Manuel', color: 'Sarı',
        postedAtLabel: 'Bugün', publishedAt: now,
      };
      for (let i = 0; i < 251; i += 1) {
        const expired = i >= 200;
        const id = await ctx.db.insert('listings', {
          ...base, gameId: `expiry-${i}`, vehicleGameId: `expiry-vehicle-${i}`,
          emergencyStartsAt: now - 60_000,
          emergencyEndsAt: expired ? now - 31_000 : now + 60_000,
        });
        if (expired) ids.push(id);
      }
      return ids;
    });
    await t.mutation(internal.emergencyListings.tick, {});
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    const states = await t.run(ctx => Promise.all(expiredIds.map(id => ctx.db.get(id))));
    expect(states.every(row => row?.status === 'closed' && row.emergencyState === 'expired')).toBe(true);
  });

  it('tam acil ilan ekranı ilk 100 ilandan sonrasını da sayfalayabilir', async () => {
    const { t, a } = await setup();
    const now = Date.now();
    await t.run(async ctx => {
      for (let i = 0; i < 121; i += 1) {
        await ctx.db.insert('listings', {
          gameId: `page-${i}`, vehicleGameId: `page-vehicle-${i}`,
          kind: 'emergency', emergencyState: 'active',
          emergencyStartsAt: now - 1_000, emergencyEndsAt: now + 60_000,
          brand: 'Tovaş', model: 'Şahin', trim: 'Standart', year: 1998, mileage: 1,
          price: 500_000, location: 'İstanbul', sellerType: 'system',
          sellerId: 'system-market', sellerName: 'Sistem', sellerRating: 5,
          status: 'active', fuel: 'Benzin', transmission: 'Manuel', color: 'Sarı',
          postedAtLabel: 'Bugün', publishedAt: now,
        });
      }
    });
    let cursor: string | null = null;
    const ids: string[] = [];
    do {
      const page: { page: Array<{ id: string }>; isDone: boolean; continueCursor: string } = await a.query(api.emergencyListings.activePaged, { paginationOpts: { cursor, numItems: 20 } });
      ids.push(...page.page.map(row => row.id));
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor !== null);
    expect(ids).toHaveLength(121);
    expect(new Set(ids).size).toBe(121);
  });
});
