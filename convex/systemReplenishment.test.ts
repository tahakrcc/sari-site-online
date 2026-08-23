/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

async function insertCatalog(t: ReturnType<typeof convexTest>, suffix: string, year = 2024) {
  return t.run((ctx) => ctx.db.insert('vehicleCatalog', {
    brand: `Brand-${suffix}`, model: `Model-${suffix}`, normalizedKey: `brand-${suffix}__model-${suffix}`,
    model3d: `model-${suffix}`, category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin',
    defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, yearsData: [{ year, marketValue: 1_000_000 }], createdAt: Date.now(),
  }));
}

async function insertSlot(t: ReturnType<typeof convexTest>, catalogId: Id<'vehicleCatalog'>, slotKey: string, listingGameId = `closed-${slotKey}`) {
  return t.run((ctx) => ctx.db.insert('systemGenerationSlots', {
    slotKey, catalogId, year: 2024, slot: 0, vehicleGameId: `old-${slotKey}`, listingGameId, createdAt: Date.now(),
  }));
}

async function insertActiveListing(t: ReturnType<typeof convexTest>, catalogId: Id<'vehicleCatalog'>, slotKey: string) {
  const catalog = await t.run((ctx) => ctx.db.get(catalogId));
  const listingGameId = `active-${slotKey}`;
  await t.run((ctx) => ctx.db.insert('listings', {
    gameId: listingGameId, vehicleGameId: `vehicle-${slotKey}`, brand: catalog!.brand, model: catalog!.model, trim: 'Prime',
    year: 2024, mileage: 10_000, price: 1_000_000, location: 'İstanbul', sellerType: 'system', sellerId: 'system-market',
    sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'white',
    postedAtLabel: 'Şimdi', publishedAt: Date.now(),
  }));
  return insertSlot(t, catalogId, slotKey, listingGameId);
}

async function createAdmin(t: ReturnType<typeof convexTest>) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'replenish-admin@example.com' }));
  const sessionId = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert('players', {
      userId, role: 'admin', displayName: 'Admin', username: 'replenish-admin', avatarInitials: 'AD', city: 'İstanbul', balance: 0,
      xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
    });
    const id = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 86_400_000 });
    await ctx.db.insert('adminMfaCredentials', { playerId, encryptedSecret: 'test', recoveryCodeHashes: [], enabledAt: Date.now(), updatedAt: Date.now() });
    await ctx.db.insert('adminMfaSessions', { playerId, authSessionId: id, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000, method: 'totp' });
    return id;
  });
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

describe('system market replenishment', () => {
  it('leaves an active slot untouched and is idempotent', async () => {
    const t = convexTest(schema, modules);
    const catalogId = await insertCatalog(t, 'active');
    const slotId = await insertActiveListing(t, catalogId, 'active-slot');
    const first = await t.mutation(internal.systemReplenishment.replenishSlot, { slotId });
    const second = await t.mutation(internal.systemReplenishment.replenishSlot, { slotId });
    expect(first).toEqual(second);
    expect(first.source).toBe('active');
    await t.run(async (ctx) => {
      expect((await ctx.db.get(slotId))?.replacementCount).toBeUndefined();
      expect(await ctx.db.query('vehicles').take(1)).toEqual([]);
    });
  });

  it('reuses a matching permanent-deletion pool vehicle before generating', async () => {
    const t = convexTest(schema, modules);
    const catalogId = await insertCatalog(t, 'pool');
    const slotId = await insertSlot(t, catalogId, 'pool-slot');
    const poolVehicleId = await t.run(async (ctx) => {
      const id = await ctx.db.insert('vehicles', {
        gameId: 'POOL-VEHICLE', brand: 'Brand-pool', model: 'Model-pool', trim: 'Archive', year: 2024, mileage: 42_000,
        color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 900_000, lastSalePrice: 880_000,
        rarity: 'standard', category: 'automobile', categoryLabel: 'Otomobil', bodyType: 'Sedan', model3d: 'model-pool',
        ownerType: 'system', ownerId: 'deletion-archive', ownerName: 'Hesap kaldırıldı', deletionArchiveState: 'pool',
        deletionArchivedAt: Date.now(), deletionTombstoneId: 'deleted:test', eligibleForReplenishment: true,
        ownershipHistory: [{ id: 'old-owner', ownerType: 'player', ownerId: 'deleted:test', ownerName: 'Hesap kaldırıldı', acquiredAt: 1, acquiredPrice: 700_000 }],
        createdAt: 1,
      });
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: 'POOL-VEHICLE', enginePercent: 77, transmissionPercent: 78, bodyPercent: 79,
        paintedParts: ['hood'], replacedParts: [], damageRecord: 10_000, airbagStatus: 'original', mileageVerified: true, overallPercent: 78,
      });
      return id;
    });
    const result = await t.mutation(internal.systemReplenishment.replenishSlot, { slotId });
    expect(result).toMatchObject({ source: 'deletion_pool', vehicleGameId: 'POOL-VEHICLE' });
    await t.run(async (ctx) => {
      const vehicle = await ctx.db.get(poolVehicleId);
      expect(vehicle).toMatchObject({ ownerId: 'system-market', ownerName: 'Sistem Pazarı' });
      expect(vehicle?.deletionArchiveState).toBeUndefined();
      expect(vehicle?.eligibleForReplenishment).toBeUndefined();
      expect(vehicle?.ownershipHistory).toHaveLength(2);
      const slot = await ctx.db.get(slotId);
      expect(slot).toMatchObject({ replacementCount: 1, lastReplenishmentSource: 'deletion_pool', vehicleGameId: 'POOL-VEHICLE' });
      expect((await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', result.listingGameId)).unique())?.status).toBe('active');
      expect((await ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', 'POOL-VEHICLE')).unique())?.enginePercent).toBe(77);
    });
  });

  it('generates a new vehicle when the deletion pool has no match', async () => {
    const t = convexTest(schema, modules);
    const catalogId = await insertCatalog(t, 'fallback');
    const slotId = await insertSlot(t, catalogId, 'fallback-slot');
    const result = await t.mutation(internal.systemReplenishment.replenishSlot, { slotId });
    expect(result.source).toBe('generated');
    await t.run(async (ctx) => {
      expect((await ctx.db.get(slotId))?.lastReplenishmentSource).toBe('generated');
      expect((await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', result.vehicleGameId)).unique())?.ownerId).toBe('system-market');
    });
  });

  it('schedules one idempotent refill when an active system listing is closed', async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const admin = await createAdmin(t);
      const catalogId = await insertCatalog(t, 'close-trigger');
      const slotId = await insertActiveListing(t, catalogId, 'close-trigger-slot');
      const original = await t.run((ctx) => ctx.db.get(slotId));
      await t.run(async (ctx) => {
        const buyer = await ctx.db.query('players').first();
        for (let index = 0; index < 110; index += 1) {
          await ctx.db.insert('offers', {
            listingGameId: original!.listingGameId,
            vehicleGameId: original!.vehicleGameId,
            buyerId: buyer!._id,
            buyerName: 'Admin',
            sellerType: 'system',
            sellerId: 'system-market',
            sellerName: 'Sistem Pazarı',
            askingPrice: 1_000_000,
            amount: 900_000,
            status: 'pending',
            events: [],
            createdAt: index,
            updatedAt: index,
          });
        }
      });
      await admin.mutation(api.admin.forceRemoveListing, { gameId: original!.listingGameId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await t.run(async (ctx) => {
        const slot = await ctx.db.get(slotId);
        expect(slot?.replacementCount).toBe(1);
        expect(slot?.listingGameId).not.toBe(original!.listingGameId);
        expect((await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', original!.listingGameId)).unique())?.status).toBe('closed');
        expect(await ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', slot!.vehicleGameId).eq('status', 'active')).first()).not.toBeNull();
        expect(await ctx.db.query('offers').withIndex('by_listing_status', (q) => q.eq('listingGameId', original!.listingGameId).eq('status', 'pending')).first()).toBeNull();
      });
      await t.mutation(internal.systemReplenishment.trigger, { reason: 'cron' });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await t.run(async (ctx) => {
        expect((await ctx.db.get(slotId))?.replacementCount).toBe(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('deduplicates concurrent triggers, continues after a slot error, and wraps the cursor next run', async () => {
    const t = convexTest(schema, modules);
    const catalogId = await insertCatalog(t, 'batch');
    for (let index = 0; index < 10; index += 1) await insertActiveListing(t, catalogId, `slot-${String(index).padStart(2, '0')}`);
    const brokenCatalogId = await insertCatalog(t, 'broken');
    await insertSlot(t, brokenCatalogId, 'slot-05-broken');
    await t.run((ctx) => ctx.db.delete(brokenCatalogId));

    const first = await t.mutation(internal.systemReplenishment.trigger, { reason: 'cron' });
    const concurrent = await t.mutation(internal.systemReplenishment.trigger, { reason: 'listing_closed' });
    expect(first.scheduled).toBe(true);
    expect(concurrent).toEqual({ scheduled: false, runId: first.runId });
    await t.finishAllScheduledFunctions(() => {});
    const firstState = await t.run((ctx) => ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', 'system-market-replenishment')).unique());
    expect(firstState).toMatchObject({ status: 'idle', processed: 11, errors: 1, totalReplacements: 0 });
    expect(firstState?.cursor).toBeUndefined();
    expect(firstState?.lastError).toContain('katalog');

    const second = await t.mutation(internal.systemReplenishment.trigger, { reason: 'cron' });
    expect(second.scheduled).toBe(true);
    expect(second.runId).not.toBe(first.runId);
    await t.finishAllScheduledFunctions(() => {});
    const secondState = await t.run((ctx) => ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', 'system-market-replenishment')).unique());
    expect(secondState).toMatchObject({ status: 'idle', processed: 11, errors: 1 });
    expect(secondState?.cursor).toBeUndefined();
  });
});
