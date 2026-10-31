/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it, vi } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { adminSystemListingPrice } from '../shared/adminSystemListingPrice';

const modules = import.meta.glob('./**/*.ts');
const transferOne = makeFunctionReference<'mutation', { vehicleGameId: string }>('adminGarageMarketMove:transferOne');

async function setup(listed: boolean) {
  const t = convexTest(schema, modules);
  const { ownerId, vehicleId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    const ownerId = await ctx.db.insert('players', {
      userId, role: 'owner', displayName: 'tk', username: 'admin_tk', avatarInitials: 'TK', city: 'İstanbul',
      balance: 0, xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5, reputationReviewCount: 0,
      purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
      followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
      unlockedProfileFrames: ['standard'], showcaseVehicleIds: ['MOVE-ONE'], createdAt: Date.now(),
    });
    const vehicleId = await ctx.db.insert('vehicles', {
      gameId: 'MOVE-ONE', brand: 'Test', model: 'Araba', trim: 'Prime', year: 2024, mileage: 10_000,
      color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
      marketValue: 900_000, lastSalePrice: 850_000, rarity: 'standard', category: 'automobile',
      ownerType: 'player', ownerId, ownerName: 'tk',
      ownershipSummaryVersion: 1, garageCapacityVersion: 1, availabilityVersion: 1,
      availability: {
        activeListingGameId: listed ? 'player-existing' : undefined,
        hasUnrepairedDamage: true, partsOnly: false, hasScrapHistory: false, updatedAt: Date.now(),
      },
      ownershipHistory: [{ id: 'old-owner', ownerType: 'player', ownerId, ownerName: 'tk', acquiredAt: 1, acquiredPrice: 850_000 }],
      createdAt: Date.now(),
    });
    await ctx.db.insert('vehicleOwnershipSummaries', {
      playerId: ownerId, activeOwnedCount: 1, activeListedCount: listed ? 1 : 0, updatedAt: Date.now(),
    });
    await ctx.db.insert('vehicleConditions', {
      vehicleGameId: 'MOVE-ONE', enginePercent: 80, transmissionPercent: 90, bodyPercent: 70,
      paintedParts: ['hood'], replacedParts: [], damagedParts: ['door_front_left'],
      damageRecord: 10_000, airbagStatus: 'original', mileageVerified: true, overallPercent: 80,
    });
    if (listed) await ctx.db.insert('listings', {
      gameId: 'player-existing', vehicleGameId: 'MOVE-ONE', brand: 'Test', model: 'Araba', trim: 'Prime',
      year: 2024, mileage: 10_000, price: 950_000, location: 'İstanbul', sellerType: 'player',
      sellerId: ownerId, sellerName: 'tk', sellerRating: 5, status: 'active',
      fuel: 'Benzin', transmission: 'Otomatik', color: 'white', postedAtLabel: 'Dün', publishedAt: Date.now(),
    });
    return { ownerId, vehicleId };
  });
  return { t, ownerId, vehicleId };
}

describe('admin garage to system market', () => {
  it('prices intact cars at market value and keeps badly damaged cars at residual value', () => {
    expect(adminSystemListingPrice(1_000_000, { damageClass: 'none', damagedParts: [] })).toBe(1_000_000);
    expect(adminSystemListingPrice(1_000_000, { damageClass: 'medium', repairCost: 100_000 })).toBe(550_000);
    expect(adminSystemListingPrice(1_000_000, { damageClass: 'total_loss', repairCost: 500_000 })).toBe(50_000);
  });
  it('moves the same vehicle, closes its previous listing, and is idempotent', async () => {
    const { t, ownerId, vehicleId } = await setup(true);
    const first = await t.mutation(transferOne, { vehicleGameId: 'MOVE-ONE' });
    expect(first).toEqual({ result: 'transferred', listingGameId: 'system-admin-move-one' });
    expect(await t.mutation(transferOne, { vehicleGameId: 'MOVE-ONE' }))
      .toEqual({ result: 'already_transferred', listingGameId: first.listingGameId });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(vehicleId)).toMatchObject({ ownerType: 'system', ownerId: 'system-market' });
      expect((await ctx.db.get(ownerId))?.showcaseVehicleIds).not.toContain('MOVE-ONE');
      const summary = await ctx.db.query('vehicleOwnershipSummaries').withIndex('by_playerId', (q) => q.eq('playerId', ownerId)).unique();
      expect(summary).toMatchObject({ activeOwnedCount: 0, activeListedCount: 0 });
      const listings = await ctx.db.query('listings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', 'MOVE-ONE')).collect();
      expect(listings.filter((listing) => listing.status === 'active')).toHaveLength(1);
      expect(listings.find((listing) => listing.gameId === 'player-existing')?.status).toBe('closed');
      expect(listings.find((listing) => listing.gameId === first.listingGameId)).toMatchObject({
        sellerType: 'system', sellerName: 'Sistem Pazarı', price: 765_000,
      });
      expect(await ctx.db.query('vehicleOwnershipEvents').withIndex('by_vehicleGameId_and_acquiredAt',
        (q) => q.eq('vehicleGameId', 'MOVE-ONE')).collect()).toHaveLength(1);
    });
  });

  it('leaves a vehicle with an open gallery agreement untouched', async () => {
    const { t, ownerId, vehicleId } = await setup(false);
    await t.run((ctx) => ctx.db.insert('galleryDeals', {
      vehicleGameId: 'MOVE-ONE', galleryOwnerId: ownerId, galleryName: 'Galeri',
      sellerId: ownerId, sellerName: 'tk', mode: 'consignment', initiatedBy: 'seller',
      price: 900_000, commissionRate: 0.05,
      status: 'pending', events: [], createdAt: Date.now(), updatedAt: Date.now(),
    }));
    expect(await t.mutation(transferOne, { vehicleGameId: 'MOVE-ONE' }))
      .toMatchObject({ result: 'blocked', reason: 'Aktif galeri anlaşması var.' });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(ownerId);
      expect(await ctx.db.query('listings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', 'MOVE-ONE')).first()).toBeNull();
    });
  });

  it('publishes a system listing that an ordinary player can purchase', async () => {
    const { t, vehicleId } = await setup(false);
    const buyerUserId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Alıcı', username: 'buyer', avatarInitials: 'AL', city: 'Ankara',
        balance: 2_000_000, xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5,
        reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
        totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [],
        achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [], createdAt: Date.now(),
      });
      return userId;
    });
    const moved = await t.mutation(transferOne, { vehicleGameId: 'MOVE-ONE' });
    const buyer = t.withIdentity({ subject: buyerUserId });
    expect(await buyer.query(api.purchases.readiness, { listingGameId: moved.listingGameId! }))
      .toMatchObject({ canPurchase: true, reason: 'ready' });
    await buyer.mutation(api.purchases.purchaseListing, { listingGameId: moved.listingGameId! });
    await t.run(async (ctx) => {
      const vehicle = await ctx.db.get(vehicleId);
      expect(vehicle?.ownerType).toBe('player');
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', moved.listingGameId!)).unique();
      expect(listing?.status).toBe('closed');
    });
  });

  it('automatically relists a vehicle bought back by admin_tk with a new listing id', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-27T00:00:00Z'));
    try {
    const { t, ownerId, vehicleId } = await setup(false);
    const owner = await t.run((ctx) => ctx.db.get(ownerId));
    const first = await t.mutation(transferOne, { vehicleGameId: 'MOVE-ONE' });
    await t.withIdentity({ subject: owner!.userId }).mutation(api.purchases.purchaseListing,
      { listingGameId: first.listingGameId! });
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    await t.run(async (ctx) => {
      expect(await ctx.db.get(vehicleId)).toMatchObject({ ownerType: 'system', ownerId: 'system-market' });
      const listings = await ctx.db.query('listings').withIndex('by_vehicle',
        (q) => q.eq('vehicleGameId', 'MOVE-ONE')).collect();
      expect(listings.filter((listing) => listing.status === 'active')).toHaveLength(1);
      expect(listings.filter((listing) => listing.sellerType === 'system')).toHaveLength(2);
      expect(listings.find((listing) => listing.status === 'active')?.gameId).not.toBe(first.listingGameId);
    });
    } finally { vi.useRealTimers(); }
  });
});
