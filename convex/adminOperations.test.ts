import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';

const playerDoc = (userId: Id<'users'>, name: string, role: 'player' | 'admin' | 'owner' = 'player') => ({
  userId, role, displayName: name, username: name.toLowerCase(), avatarInitials: name.slice(0, 2), avatarStyle: 'driver', unlockedAvatarStyles: ['driver'],
  city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
  purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [],
  achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
});

async function fixture(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const playerUserId = await ctx.db.insert('users', {});
    const adminUserId = await ctx.db.insert('users', {});
    const playerId = await ctx.db.insert('players', playerDoc(playerUserId, 'Target'));
    const adminPlayerId = await ctx.db.insert('players', playerDoc(adminUserId, 'Admin', 'admin'));
    const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 100_000 });
    await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 100_000 });
    const catalogId = await ctx.db.insert('vehicleCatalog', {
      brand: 'Aurin', model: 'A4', model3d: 'aurin-a4', category: 'Otomobil', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
      baseMarketValue: 1_500_000, yearsData: [{ year: 2025, marketValue: 1_700_000 }], createdAt: Date.now(),
    });
    return { playerUserId, adminUserId, playerId, adminPlayerId, sessionId, catalogId };
  });
}

describe('admin operations', () => {
  it('denies anonymous, player and unverified admin access', async () => {
    const t = convexTest(schema, modules);
    const f = await fixture(t);
    const args = { paginationOpts: { numItems: 10, cursor: null } };
    await expect(t.query(api.adminOperations.transactionsPaged, args)).rejects.toThrow();
    await expect(t.withIdentity({ subject: f.playerUserId }).query(api.adminOperations.transactionsPaged, args)).rejects.toThrow('admin');
    await expect(t.withIdentity({ subject: f.adminUserId }).query(api.adminOperations.transactionsPaged, args)).rejects.toThrow('ACCESS');
  });

  it('paginates and filters newest transactions and disables tombstone profile links', async () => {
    const t = convexTest(schema, modules);
    const f = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('transactions', { listingGameId: 'L-OLD', vehicleGameId: 'V-OLD', buyerType: 'player', buyerId: f.playerId, buyerName: 'Target', sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem', price: 10, source: 'listing', completedAt: 10 });
      await ctx.db.insert('transactions', { listingGameId: 'L-NEW', vehicleGameId: 'V-NEW', buyerType: 'player', buyerId: 'deleted:tombstone', buyerName: 'Old PII', sellerType: 'player', sellerId: f.playerId, sellerName: 'Target', price: 20, source: 'offer', completedAt: 20 });
    });
    const admin = t.withIdentity({ subject: `${f.adminUserId}|${f.sessionId}` });
    const first = await admin.query(api.adminOperations.transactionsPaged, { paginationOpts: { numItems: 1, cursor: null } });
    expect(first.page[0].listingGameId).toBe('L-NEW');
    expect(first.page[0].buyer).toEqual({ id: null, name: 'Hesap kaldırıldı' });
    const filtered = await admin.query(api.adminOperations.transactionsPaged, { paginationOpts: { numItems: 10, cursor: null }, buyerId: f.playerId });
    expect(filtered.page.map((row: { listingGameId: string }) => row.listingGameId)).toEqual(['L-OLD']);
  });

  it('lists verified App Store and Play Store purchases newest first for admins', async () => {
    const t = convexTest(schema, modules);
    const f = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('storePurchases', {
        playerId: f.playerId, platform: 'ios', productId: 'coins75k', externalTransactionId: 'apple:old', tokenFingerprint: 'old-token',
        coins: 75_000, bonusPromotionCount: 0, status: 'granted', verifiedAt: 10, serverFinalizationStatus: 'not_required',
      });
      await ctx.db.insert('storePurchases', {
        playerId: f.playerId, platform: 'android', productId: 'coins2m', externalTransactionId: 'google:new', tokenFingerprint: 'new-token',
        coins: 2_000_000, bonusPromotionCount: 2, status: 'granted', verifiedAt: 20, serverFinalizationStatus: 'failed', serverFinalizationAttempts: 2, serverFinalizationError: 'consume failed',
      });
    });
    const admin = t.withIdentity({ subject: `${f.adminUserId}|${f.sessionId}` });
    const result = await admin.query(api.adminOperations.storePurchasesPaged, { paginationOpts: { numItems: 10, cursor: null } });
    expect(result.page.map((purchase: { productId: string }) => purchase.productId)).toEqual(['coins2m', 'coins75k']);
    expect(result.page[0]).toMatchObject({ playerName: 'Target', username: 'target', platform: 'android', finalizationStatus: 'failed' });
  });

  it('adds once, notifies/audits, archives safely, and denies closed targets', async () => {
    const t = convexTest(schema, modules);
    const f = await fixture(t);
    const admin = t.withIdentity({ subject: `${f.adminUserId}|${f.sessionId}` });
    const input = { playerId: f.playerId, catalogId: f.catalogId, year: 2025, mileage: 100, trim: 'Premium', color: 'black', colorName: 'Siyah', reason: 'Destek düzeltmesi', idempotencyKey: 'add-operation-0001' };
    const added = await admin.mutation(api.adminOperations.addVehicleToGarage, input);
    const duplicate = await admin.mutation(api.adminOperations.addVehicleToGarage, input);
    expect(duplicate).toEqual({ vehicleGameId: added.vehicleGameId, duplicate: true });
    await expect(admin.mutation(api.adminOperations.addVehicleToGarage, { ...input, mileage: 101 })).rejects.toThrow('farklı bir istek');
    await expect(admin.mutation(api.adminOperations.addVehicleToGarage, { ...input, reason: 'Farklı neden' })).rejects.toThrow('farklı bir istek');
    await t.run(async (ctx) => {
      expect(await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', added.vehicleGameId)).unique()).not.toBeNull();
      expect((await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', f.playerId)).first())?.message).toBe('Admin tarafından garajınıza araç eklendi');
      expect(await ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', f.playerId)).take(10)).toHaveLength(1);
    });
    const listingId = await t.run(async (ctx) => ctx.db.insert('listings', {
      gameId: 'ACTIVE-ADMIN', vehicleGameId: added.vehicleGameId, brand: 'Aurin', model: 'A4', trim: 'Premium', year: 2025, mileage: 100, price: 2_000_000,
      location: 'İstanbul', sellerType: 'player', sellerId: f.playerId, sellerName: 'Target', sellerRating: 0, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'black', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
    }));
    const archiveArgs = { playerId: f.playerId, vehicleGameId: added.vehicleGameId, reason: 'Hatalı admin eklemesi', idempotencyKey: 'archive-operation-0001' };
    await expect(admin.mutation(api.adminOperations.archiveGarageVehicle, archiveArgs)).rejects.toThrow('aktif ilandayken');
    await t.run((ctx) => ctx.db.patch(listingId, { status: 'closed' }));
    const archived = await admin.mutation(api.adminOperations.archiveGarageVehicle, archiveArgs);
    expect((await admin.mutation(api.adminOperations.archiveGarageVehicle, archiveArgs)).duplicate).toBe(true);
    await expect(admin.mutation(api.adminOperations.archiveGarageVehicle, { ...archiveArgs, reason: 'Başka kaldırma nedeni' })).rejects.toThrow('farklı bir istek');
    await t.run(async (ctx) => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', archived.vehicleGameId)).unique();
      expect(vehicle?.deletionArchiveState).toBe('admin_removed');
      expect(vehicle?.eligibleForReplenishment).toBe(false);
      const notices = await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', f.playerId)).take(10);
      expect(notices.some((notice) => notice.message === 'Admin tarafından garajınızdaki araç kaldırıldı')).toBe(true);
      expect(await ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', f.playerId)).take(10)).toHaveLength(2);
    });
    await t.run((ctx) => ctx.db.patch(f.playerId, { accountStatus: 'deletion_pending', deletionRequestedAt: Date.now() }));
    await expect(admin.mutation(api.adminOperations.addVehicleToGarage, { ...input, idempotencyKey: 'add-operation-0002' })).rejects.toThrow('Kapalı');
  });
});
