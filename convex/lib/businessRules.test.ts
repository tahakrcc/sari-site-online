import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from '../schema';
import { Id } from '../_generated/dataModel';
import { modules } from '../test.setup';
import { assertVehicleAvailable } from './vehicleAvailability';
import { hasInspectionAccess } from './inspectionAccess';
import { levelFromXp, unlockedFramesForLevel, xpRequiredForLevel } from './leveling';
import { assertAmount } from './validate';
import { xpPatch } from './xp';
import { settleDirectSale, settleSale } from './trade';
import { galleryTrustScore, galleryTier, showcaseSlots } from './gallery';

describe('vehicle availability', () => {
  it('blocks a vehicle with an active sale listing', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      await ctx.db.insert('listings', {
        gameId: 'listing-active',
        vehicleGameId: 'vehicle-1',
        brand: 'Auron',
        model: 'A5',
        trim: 'Prime',
        year: 2024,
        mileage: 10_000,
        price: 2_000_000,
        location: 'İstanbul',
        sellerType: 'system',
        sellerId: 'system-market',
        sellerName: 'Sistem Pazarı',
        sellerRating: 5,
        status: 'active',
        fuel: 'Benzin',
        transmission: 'Otomatik',
        color: 'blue',
        postedAtLabel: 'Şimdi',
        publishedAt: Date.now(),
      });

      await expect(assertVehicleAvailable(ctx, 'vehicle-1')).rejects.toThrow('aktif bir satış ilanında');
    });
  });

  it('blocks a vehicle until its confirmed rental is returned', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', { email: 'owner@example.com' });
      const renterUserId = await ctx.db.insert('users', { email: 'renter@example.com' });
      const ownerId = await ctx.db.insert('players', playerDocument(ownerUserId, 'Owner'));
      const renterId = await ctx.db.insert('players', playerDocument(renterUserId, 'Renter'));
      const bookingId = await ctx.db.insert('rentalBookings', {
        listingGameId: 'rental-1',
        section: 'rental',
        title: 'Auron A5',
        vehicleGameId: 'vehicle-2',
        ownerId,
        renterId,
        renterName: 'Renter',
        startDate: Date.now(),
        endDate: Date.now() + 86_400_000,
        days: 1,
        unitPrice: 2_000,
        total: 2_000,
        status: 'confirmed',
        createdAt: Date.now(),
      });

      await expect(assertVehicleAvailable(ctx, 'vehicle-2')).rejects.toThrow('devam eden bir kiralaması');
      await ctx.db.patch(bookingId, { status: 'completed' });
      await expect(assertVehicleAvailable(ctx, 'vehicle-2')).resolves.toBeUndefined();
    });
  });
});

describe('economy and leveling rules', () => {
  it('rejects invalid economy amounts', () => {
    expect(() => assertAmount(Number.NaN)).toThrow('geçersiz');
    expect(() => assertAmount(0)).toThrow('sıfırdan büyük');
    expect(() => assertAmount(1_000_000_000_001)).toThrow('çok yüksek');
    expect(assertAmount(25_000)).toBe(25_000);
  });

  it('recomputes level and unlocked frames from awarded XP', () => {
    const patch = xpPatch(900, 'standard', [{ amount: 100 }]);
    expect(patch.xp).toBe(1_000);
    expect(patch.level).toBe(levelFromXp(1_000));
    expect(patch.unlockedProfileFrames).toEqual(unlockedFramesForLevel(patch.level));
    expect(xpRequiredForLevel(patch.level)).toBeLessThanOrEqual(patch.xp);
  });
});

describe('gallery progression rules', () => {
  it('unlocks larger showcases without changing tier boundaries', () => {
    expect(galleryTier(8)).toBe(1);
    expect(galleryTier(15)).toBe(2);
    expect(galleryTier(25)).toBe(3);
    expect([showcaseSlots(8), showcaseSlots(15), showcaseSlots(25)]).toEqual([3, 6, 10]);
  });

  it('rewards completed sales, inspections and reliable deals in trust score', () => {
    const newGallery = galleryTrustScore({ rating: 0, successfulSales: 0, totalSales: 0, inspectionShareRate: 0, acceptedDeals: 0, cancelledDeals: 0 });
    const trustedGallery = galleryTrustScore({ rating: 4.8, successfulSales: 20, totalSales: 20, inspectionShareRate: 1, acceptedDeals: 18, cancelledDeals: 2 });
    expect(newGallery).toBeLessThan(30);
    expect(trustedGallery).toBeGreaterThanOrEqual(90);
  });
});

describe('inspection-gated messaging', () => {
  it('grants access only after the buyer has an inspection', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'buyer@example.com' });
      const buyerId = await ctx.db.insert('players', playerDocument(userId, 'Buyer'));
      expect(await hasInspectionAccess(ctx, 'listing-inspection', buyerId)).toBe(false);

      await ctx.db.insert('inspections', {
        listingGameId: 'listing-inspection',
        vehicleGameId: 'vehicle-inspection',
        requestedBy: buyerId,
        fee: 7_500,
        inspectedAt: Date.now(),
        condition: {
          enginePercent: 90,
          transmissionPercent: 90,
          bodyPercent: 85,
          paintedParts: [],
          replacedParts: [],
          damageRecord: 0,
          airbagStatus: 'original',
          mileageVerified: true,
          overallPercent: 88,
        },
      });

      expect(await hasInspectionAccess(ctx, 'listing-inspection', buyerId)).toBe(true);
    });
  });
});

describe('consignment settlement', () => {
  it('pays the owner and gallery before transferring the vehicle', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', { email: 'consignor@example.com' });
      const galleryUserId = await ctx.db.insert('users', { email: 'gallery@example.com' });
      const buyerUserId = await ctx.db.insert('users', { email: 'buyer2@example.com' });
      const ownerId = await ctx.db.insert('players', playerDocument(ownerUserId, 'Consignor'));
      const galleryId = await ctx.db.insert('players', playerDocument(galleryUserId, 'Gallery'));
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Buyer'));
      const now = Date.now();
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'vehicle-consigned', brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
        mileage: 5_000, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1_000_000, lastSalePrice: 500_000, rarity: 'standard', ownerType: 'player',
        ownerId, ownerName: 'Consignor',
        ownershipHistory: [{ id: 'own-1', ownerType: 'player', ownerId, ownerName: 'Consignor', acquiredAt: now, acquiredPrice: 500_000 }],
        createdAt: now,
      });
      const listingId = await ctx.db.insert('listings', {
        gameId: 'listing-consigned', vehicleGameId: 'vehicle-consigned', brand: 'Auron', model: 'A5', trim: 'Prime',
        year: 2024, mileage: 5_000, price: 1_000_000, location: 'İstanbul', sellerType: 'player',
        sellerId: galleryId, sellerName: 'Gallery', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'blue', consignedById: ownerId, listedByGalleryId: galleryId,
        commissionRate: 0.1, postedAtLabel: 'Şimdi', publishedAt: now,
      });

      const buyer = (await ctx.db.get(buyerId))!;
      const listing = (await ctx.db.get(listingId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;
      await settleSale(ctx, { buyer, listing, vehicle, price: 1_000_000, source: 'listing' });

      expect((await ctx.db.get(buyerId))?.balance).toBe(1_500_000);
      expect((await ctx.db.get(ownerId))?.balance).toBe(3_400_000);
      expect((await ctx.db.get(galleryId))?.balance).toBe(2_600_000);
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(buyerId);
      expect((await ctx.db.get(listingId))?.status).toBe('closed');
    });
  });
});

describe('direct settlement safeguards', () => {
  it('refuses to transfer a player vehicle without the matching seller', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', { email: 'direct-owner@example.com' });
      const buyerUserId = await ctx.db.insert('users', { email: 'direct-buyer@example.com' });
      const ownerId = await ctx.db.insert('players', playerDocument(ownerUserId, 'Owner'));
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Buyer'));
      const now = Date.now();
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'vehicle-direct', brand: 'Nord', model: 'XR', trim: 'GT', year: 2025,
        mileage: 1_000, color: 'blue', colorName: 'Mavi', fuel: 'Hibrit', transmission: 'Otomatik',
        marketValue: 900_000, lastSalePrice: 700_000, rarity: 'standard', ownerType: 'player',
        ownerId, ownerName: 'Owner',
        ownershipHistory: [{ id: 'own-direct', ownerType: 'player', ownerId, ownerName: 'Owner', acquiredAt: now, acquiredPrice: 700_000 }],
        createdAt: now,
      });
      const buyer = (await ctx.db.get(buyerId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;

      await expect(settleDirectSale(ctx, { buyer, seller: null, vehicle, price: 900_000, source: 'direct' }))
        .rejects.toThrow('Araç sahipliği');
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(ownerId);
      expect((await ctx.db.get(buyerId))?.balance).toBe(2_500_000);
    });
  });
});

function playerDocument(userId: Id<'users'>, name: string) {
  return {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('en-US'),
    avatarInitials: name.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance: 2_500_000,
    reservedBalance: 0,
    xp: 0,
    level: 1,
    levelTitle: 'Acemi Satıcı',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
  };
}
