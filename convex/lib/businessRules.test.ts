import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from '../schema';
import { Id } from '../_generated/dataModel';
import { api, internal } from '../_generated/api';
import { modules } from '../test.setup';
import { assertVehicleAvailable } from './vehicleAvailability';
import { DEFAULT_BROKERAGE_SETTINGS } from './brokerage';
import { hasInspectionAccess } from './inspectionAccess';
import { levelFromXp, levelUpBonus, marketValueXpBonus, unlockedFramesForLevel, xpRequiredForLevel, xpRewards } from './leveling';
import { assertAmount } from './validate';
import { xpPatch } from './xp';
import { publicBuyerName, settleDirectSale, settleSale, transferVehicle } from './trade';
import { newGalleryProgression } from '../../shared/galleryProgression';
import { galleryWeeklyUpkeep } from './economy';
import { galleryTrustScore, galleryTier, inventorySlots, showcaseSlots } from './gallery';
import { GALLERY_CONTEST_REWARDS, getContestWeek } from './contest';
import { LISTING_FREE_QUOTA, listingFeeFor } from '../listings';
import { ACHIEVEMENTS } from './achievements';
import { assertBuyRequestCriteria, buyRequestExpiry } from '../buyRequests';
import { FIRST_TRADE_ACHIEVEMENT_XP } from '../../shared/progressionConfig';

describe('vehicle availability', () => {
  it('keeps a vehicle out of other transfer paths during a brokerage sale and releases it afterward', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'sale-locked-car', brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
        mileage: 10_000, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 2_000_000, lastSalePrice: 2_000_000, rarity: 'standard', ownerType: 'system',
        ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: [], createdAt: now,
      });
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'Seller'));
      const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', {
        version: 1, status: 'published', settings: DEFAULT_BROKERAGE_SETTINGS,
        createdAt: now, createdBy: playerId, publishedAt: now,
      });
      const sessionId = await ctx.db.insert('brokerageSaleSessions', {
        playerId, vehicleGameId: 'sale-locked-car', status: 'traveling', revision: 0,
        requestId: 'sale-lock-test', settingsVersionId, npcName: 'Emre', npcVisualKey: 'emre',
        locationName: 'Otopark', vehicleSnapshot: {
          brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024, mileage: 10_000,
          marketValue: 2_000_000, acquisitionPrice: null, damageClass: null,
          paintedParts: [], replacedParts: [], damagedParts: [], structuralCondition: null,
          airbagStatus: null, enginePercent: null, transmissionPercent: null, drivability: null,
        }, askingPrice: 1_000_000, createdAt: now, updatedAt: now,
        travelReadyAt: now + 30_000, conversationExpiresAt: now + 600_000, reservedDailyRight: true,
      });
      const lockId = await ctx.db.insert('brokerageSaleLocks', {
        vehicleGameId: 'sale-locked-car', sessionId,
        active: true, expiresAt: now + 60_000, updatedAt: now,
      });
      await expect(assertVehicleAvailable(ctx, 'sale-locked-car')).rejects.toThrow('Simsarlık satış görüşmesinde');
      const lockedVehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'sale-locked-car')).unique())!;
      const buyer = (await ctx.db.get(playerId))!;
      await expect(transferVehicle(ctx, lockedVehicle, buyer, 1_000_000, now)).rejects.toThrow('BROKERAGE_SALE_LOCKED');
      await ctx.db.patch(lockId, { active: false });
      await expect(assertVehicleAvailable(ctx, 'sale-locked-car')).resolves.toBeTruthy();
    });
  });

  it('blocks a vehicle with an active sale listing', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      await ctx.db.insert('vehicles', {
        gameId: 'vehicle-1', brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
        mileage: 10_000, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 2_000_000, lastSalePrice: 2_000_000, rarity: 'standard', ownerType: 'system',
        ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: [], createdAt: Date.now(),
      });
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

  it('finds an unexpired trade even behind multiple expired rows', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const proposerUser = await ctx.db.insert('users', {});
      const recipientUser = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerDocument(proposerUser, 'Proposer'));
      const recipientId = await ctx.db.insert('players', playerDocument(recipientUser, 'Recipient'));
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'vehicle-traded', brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
        mileage: 5_000, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 400_000, lastSalePrice: 400_000, rarity: 'standard', ownerType: 'player',
        ownerId: proposerId, ownerName: 'Proposer',
        ownershipHistory: [{ id: 'own-1', ownerType: 'player', ownerId: proposerId, ownerName: 'Proposer', acquiredAt: now, acquiredPrice: 400_000 }],
        createdAt: now,
      });
      const insertTrade = (suffix: string, expiresAt: number) => ctx.db.insert('tradeOffers', {
        listingGameId: `listing-${suffix}`, targetVehicleGameId: `target-${suffix}`,
        offeredVehicleGameId: 'vehicle-traded', proposerId, proposerName: 'Proposer',
        recipientId, recipientName: 'Recipient', targetVehicleTitle: 'Target',
        offeredVehicleTitle: 'Offered', targetVehicleValue: 500_000, offeredVehicleValue: 400_000,
        offeredVehicleScrapHistory: false, cashAmount: 0, feeEstimate: 10_000,
        status: 'pending' as const, events: [], expiresAt, createdAt: now, updatedAt: now,
      });
      await insertTrade('expired-1', now - 3000);
      await insertTrade('expired-2', now - 2000);
      await insertTrade('expired-3', now - 1000);
      await insertTrade('valid', now + 60_000);
      await expect(assertVehicleAvailable(ctx, 'vehicle-traded')).rejects.toThrow('takas teklifi');
    });
  });

});

describe('economy and leveling rules', () => {
  it('keeps normal player names and gives staff a stable per-vehicle market alias', () => {
    const player = { _id: 'player-1' as Id<'players'>, role: 'player' as const, displayName: 'Gerçek Oyuncu' };
    const admin = { _id: 'admin-1' as Id<'players'>, role: 'admin' as const, displayName: 'ADMİN' };
    expect(publicBuyerName(player, 'CAR-1')).toBe('Gerçek Oyuncu');
    expect(publicBuyerName(admin, 'CAR-1')).toBe(publicBuyerName(admin, 'CAR-1'));
    expect(publicBuyerName(admin, 'CAR-1')).not.toBe('ADMİN');
    expect(publicBuyerName(admin, 'CAR-2')).not.toBe(publicBuyerName(admin, 'CAR-1'));
  });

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

  it('slows early trade leveling without changing the XP thresholds', () => {
    const firstPurchaseAchievement = FIRST_TRADE_ACHIEVEMENT_XP;
    const firstSaleAwards = xpRewards.sale + xpRewards.first_sale + FIRST_TRADE_ACHIEVEMENT_XP;
    const lowPurchase = xpRewards.purchase + marketValueXpBonus(400_000);
    const lowSale = xpRewards.sale + marketValueXpBonus(400_000);
    const premiumPurchase = xpRewards.purchase + marketValueXpBonus(7_000_000);
    const premiumSale = xpRewards.sale + marketValueXpBonus(7_000_000);

    expect(ACHIEVEMENTS.find((achievement) => achievement.id === 'first-purchase')?.xp).toBe(FIRST_TRADE_ACHIEVEMENT_XP);
    expect(ACHIEVEMENTS.find((achievement) => achievement.id === 'first-sale')?.xp).toBe(FIRST_TRADE_ACHIEVEMENT_XP);
    expect(levelFromXp(lowPurchase + firstPurchaseAchievement)).toBe(3);
    expect(levelFromXp(premiumPurchase + firstPurchaseAchievement)).toBe(3);

    const lowAfterSix = lowPurchase + firstPurchaseAchievement + firstSaleAwards + lowPurchase + lowSale + lowPurchase + lowSale;
    expect(levelFromXp(lowAfterSix)).toBe(8);
    expect(levelFromXp(lowAfterSix + lowPurchase + lowSale + lowPurchase + lowSale + lowPurchase)).toBe(10);

    const premiumAfterSix = premiumPurchase + firstPurchaseAchievement
      + firstSaleAwards + marketValueXpBonus(7_000_000)
      + premiumPurchase + premiumSale + premiumPurchase + premiumSale;
    expect(levelFromXp(premiumAfterSix)).toBe(9);
    expect(levelFromXp(premiumAfterSix + premiumPurchase + premiumSale)).toBe(10);
  });

  it('caps market-value XP and reduces cumulative level cash rewards', () => {
    expect([400_000, 1_000_000, 2_000_000, 4_000_000, 7_000_000].map(marketValueXpBonus)).toEqual([0, 25, 50, 75, 100]);
    expect(levelUpBonus(1, 10)).toBe(397_000);
    expect(levelUpBonus(1, 100)).toBe(17_632_000);
  });

  it('does not downgrade an existing player when the XP curve changes', () => {
    const migrated = xpPatch(2_200, 'gold', [{ amount: 40 }], ['driver'], 10);
    expect(migrated.level).toBe(10);
    expect(migrated.xp).toBeGreaterThanOrEqual(xpRequiredForLevel(10));
  });

  it('keeps early levels intact and softens the late-game XP curve', () => {
    expect(xpRequiredForLevel(10)).toBe(2_700);
    expect(xpRequiredForLevel(25)).toBe(18_300);
    expect(xpRequiredForLevel(50)).toBe(71_800);
    expect(xpRequiredForLevel(70)).toBe(139_350);
    expect(xpRequiredForLevel(90)).toBe(228_900);
    expect(xpRequiredForLevel(100)).toBe(281_925);
  });
});

describe('gallery progression rules', () => {
  it('keeps showcase capacity fixed at three across gallery tiers', () => {
    expect(galleryTier(8)).toBe(1);
    expect(galleryTier(15)).toBe(2);
    expect(galleryTier(25)).toBe(3);
    expect([showcaseSlots(8), showcaseSlots(15), showcaseSlots(25)]).toEqual([3, 3, 3]);
  });

  it('adds five gallery inventory slots at level 75', () => {
    expect(inventorySlots(74)).toBe(40);
    expect(inventorySlots(75)).toBe(45);
  });

  it('rewards completed sales, inspections and reliable deals in trust score', () => {
    const newGallery = galleryTrustScore({ rating: 0, successfulSales: 0, totalSales: 0, inspectionShareRate: 0, acceptedDeals: 0, cancelledDeals: 0 });
    const trustedGallery = galleryTrustScore({ rating: 4.8, successfulSales: 20, totalSales: 20, inspectionShareRate: 1, acceptedDeals: 18, cancelledDeals: 2 });
    expect(newGallery).toBeLessThan(30);
    expect(trustedGallery).toBeGreaterThanOrEqual(90);
  });

  it('limits weekly gallery cash prizes to the first three places', () => {
    expect(GALLERY_CONTEST_REWARDS.map((reward) => reward.rank)).toEqual([1, 2, 3]);
    expect(GALLERY_CONTEST_REWARDS.map((reward) => reward.amount)).toEqual([1_000_000, 600_000, 350_000]);
    expect(GALLERY_CONTEST_REWARDS.map((reward) => reward.xp)).toEqual([1_000, 650, 400]);
  });

  it('keeps gallery voting on a seven-day real calendar window', () => {
    const week = getContestWeek(Date.UTC(2026, 7, 13, 12));
    expect(week.endsAt - week.startsAt).toBe(7 * 24 * 60 * 60 * 1000);
  });
});

describe('real-time buy request expiry', () => {
  it('upgrades legacy short expirations to seven real days', () => {
    const createdAt = Date.UTC(2026, 7, 14, 12);
    const legacyExpiry = createdAt + 14 * 60 * 60 * 1000;
    expect(buyRequestExpiry({ createdAt, expiresAt: legacyExpiry })).toBe(createdAt + 7 * 24 * 60 * 60 * 1000);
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
      await ctx.db.patch(galleryId, { gallery: { id: 'consignment-gallery', name: 'Gallery', slug: 'gallery', description: '', theme: 'classic', foundedAt: Date.now(), ...newGalleryProgression(0) } });
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Buyer'));
      const now = Date.now();
      const listingCoverId = await ctx.storage.store(new Blob(['listing-cover'], { type: 'image/jpeg' }));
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
        consignmentMinimumSalePrice: 1_000_000,
        commissionRate: 0.1, postedAtLabel: 'Şimdi', publishedAt: now,
        mediaStorageIds: [listingCoverId], mediaCount: 1,
      });

      const buyer = (await ctx.db.get(buyerId))!;
      const listing = (await ctx.db.get(listingId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;
      await settleSale(ctx, { buyer, listing, vehicle, price: 1_000_000, source: 'listing' });

      // 1.000.000 ₺ satış: galeri komisyonu %10 → 100.000 galeriye, 900.000 asıl sahibe.
      // Asıl sahibin payından ayrıca %2 piyasa komisyonu (18.000) kesilir → net 882.000.
      expect((await ctx.db.get(buyerId))?.balance).toBe(1_500_000);
      expect((await ctx.db.get(ownerId))?.balance).toBe(3_382_000);
      expect((await ctx.db.get(galleryId))?.balance).toBe(2_600_000);
      expect((await ctx.db.get(galleryId))?.gallery?.progressionConsignmentSales).toBe(1);
      expect((await ctx.db.get(galleryId))?.successfulSaleCount).toBe(0);
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(buyerId);
      expect((await ctx.db.get(vehicleId))?.acquisitionPhotoStorageId).toBe(listingCoverId);
      expect((await ctx.db.get(vehicleId))?.showcasePhotoStorageId).toBeUndefined();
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

  it('refuses a direct sale between blocked players', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const sellerUserId = await ctx.db.insert('users', { email: 'blocked-seller@example.com' });
      const buyerUserId = await ctx.db.insert('users', { email: 'blocked-buyer@example.com' });
      const sellerId = await ctx.db.insert('players', playerDocument(sellerUserId, 'Blocked Seller'));
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Blocked Buyer'));
      const now = Date.now();
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'vehicle-blocked', brand: 'Nord', model: 'XR', trim: 'GT', year: 2025,
        mileage: 1_000, color: 'blue', colorName: 'Mavi', fuel: 'Hibrit', transmission: 'Otomatik',
        marketValue: 900_000, lastSalePrice: 700_000, rarity: 'standard', ownerType: 'player',
        ownerId: sellerId, ownerName: 'Blocked Seller',
        ownershipHistory: [{ id: 'own-blocked', ownerType: 'player', ownerId: sellerId, ownerName: 'Blocked Seller', acquiredAt: now, acquiredPrice: 700_000 }],
        createdAt: now,
      });
      await ctx.db.insert('playerBlocks', { blockerId: sellerId, blockedId: buyerId, createdAt: now });
      const seller = (await ctx.db.get(sellerId))!;
      const buyer = (await ctx.db.get(buyerId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;

      await expect(settleDirectSale(ctx, { buyer, seller, vehicle, price: 900_000, source: 'direct' }))
        .rejects.toThrow('Engellenen oyuncular');
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(sellerId);
    });
  });

  it('allows a seven-day return sale without granting repeat progression', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const firstOwnerUserId = await ctx.db.insert('users', { email: 'return-owner@example.com' });
      const currentOwnerUserId = await ctx.db.insert('users', { email: 'return-seller@example.com' });
      const firstOwnerId = await ctx.db.insert('players', playerDocument(firstOwnerUserId, 'Return Owner'));
      const currentOwnerId = await ctx.db.insert('players', playerDocument(currentOwnerUserId, 'Return Seller'));
      const now = Date.now();
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'vehicle-return', brand: 'Nord', model: 'XR', trim: 'GT', year: 2025,
        mileage: 1_000, color: 'blue', colorName: 'Mavi', fuel: 'Hibrit', transmission: 'Otomatik',
        marketValue: 900_000, lastSalePrice: 900_000, rarity: 'standard', ownerType: 'player',
        ownerId: currentOwnerId, ownerName: 'Return Seller',
        ownershipHistory: [
          { id: 'own-return-1', ownerType: 'player', ownerId: firstOwnerId, ownerName: 'Return Owner', acquiredAt: now - 10_000, acquiredPrice: 900_000, releasedAt: now - 5_000 },
          { id: 'own-return-2', ownerType: 'player', ownerId: currentOwnerId, ownerName: 'Return Seller', acquiredAt: now - 5_000, acquiredPrice: 900_000 },
        ],
        createdAt: now - 10_000,
      });
      await ctx.db.insert('transactions', {
        listingGameId: 'previous-return-sale', vehicleGameId: 'vehicle-return',
        buyerType: 'player', buyerId: currentOwnerId, buyerName: 'Return Seller',
        sellerType: 'player', sellerId: firstOwnerId, sellerName: 'Return Owner',
        price: 900_000, source: 'direct', completedAt: now - 5_000,
      });

      const buyer = (await ctx.db.get(firstOwnerId))!;
      const seller = (await ctx.db.get(currentOwnerId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;
      await settleDirectSale(ctx, { buyer, seller, vehicle, price: 900_000, source: 'direct' });

      const buyerAfter = (await ctx.db.get(firstOwnerId))!;
      const sellerAfter = (await ctx.db.get(currentOwnerId))!;
      expect(buyerAfter.purchaseCount).toBe(0);
      expect(sellerAfter.saleCount).toBe(0);
      expect(buyerAfter.xp).toBe(buyer.xp);
      expect(sellerAfter.xp).toBe(seller.xp);
      expect((await ctx.db.get(vehicleId))?.ownerId).toBe(firstOwnerId);
    });
  });
});

describe('offer state transitions', () => {
  it('does not let a seller accept their own counteroffer as the original amount', async () => {
    const t = convexTest(schema, modules);
    let sellerUserId!: Id<'users'>;
    let offerId!: Id<'offers'>;

    await t.run(async (ctx) => {
      sellerUserId = await ctx.db.insert('users', { email: 'offer-seller@example.com' });
      const buyerUserId = await ctx.db.insert('users', { email: 'offer-buyer@example.com' });
      const sellerId = await ctx.db.insert('players', playerDocument(sellerUserId, 'Offer Seller'));
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Offer Buyer'));
      offerId = await ctx.db.insert('offers', {
        listingGameId: 'listing-countered',
        vehicleGameId: 'vehicle-countered',
        buyerId,
        buyerName: 'Offer Buyer',
        sellerType: 'player',
        sellerId,
        sellerName: 'Offer Seller',
        askingPrice: 1_000_000,
        amount: 700_000,
        counterAmount: 850_000,
        status: 'countered',
        events: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const asSeller = t.withIdentity({ subject: sellerUserId });
    await expect(asSeller.mutation(api.offers.respond, { offerId, action: 'accept' }))
      .rejects.toThrow('Bekleyen teklifi yalnızca satıcı kabul edebilir');
  });
});

describe('account deletion integrity', () => {
  it('closes listings immediately, blocks normal APIs and restores garage without reopening listings', async () => {
    const t = convexTest(schema, modules);
    let userId!: Id<'users'>;
    let playerId!: Id<'players'>;
    let listingId!: Id<'listings'>;
    let vehicleId!: Id<'vehicles'>;
    await t.run(async (ctx) => {
      userId = await ctx.db.insert('users', { email: 'lifecycle@example.com' });
      playerId = await ctx.db.insert('players', { ...playerDocument(userId, 'Lifecycle'), profileFrame: 'gold', equippedBadgeId: 'founder' });
      vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'lifecycle-vehicle', brand: 'Test', model: 'Keep', trim: 'Base', year: 2025, mileage: 1,
        color: 'yellow', colorName: 'Sarı', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1_000,
        lastSalePrice: 900, rarity: 'standard', ownerType: 'player', ownerId: playerId, ownerName: 'Lifecycle',
        ownershipHistory: [{ id: 'own-life', ownerType: 'player', ownerId: playerId, ownerName: 'Lifecycle', acquiredAt: Date.now(), acquiredPrice: 900 }], createdAt: Date.now(),
      });
      listingId = await ctx.db.insert('listings', {
        gameId: 'lifecycle-listing', vehicleGameId: 'lifecycle-vehicle', brand: 'Test', model: 'Keep', trim: 'Base', year: 2025,
        mileage: 1, price: 1_000, location: 'İstanbul', sellerType: 'player', sellerId: playerId, sellerName: 'Lifecycle',
        sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'yellow', searchTokens: 'test keep', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
    });
    const client = t.withIdentity({ subject: userId });
    const request = await client.mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
    expect(request.deadlineAt - request.requestedAt).toBe(30 * 24 * 60 * 60 * 1000);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(listingId))?.status).toBe('closed');
      expect((await ctx.db.get(vehicleId))?.deletionArchiveState).toBe('grace');
    });
    await expect(client.mutation(api.players.updatePreferences, { locale: 'tr' })).rejects.toThrow('ACCOUNT_CLOSED');
    await expect(client.query(api.listings.searchGlobal, { query: 'test' })).resolves.toEqual([]);
    await expect(client.mutation(api.players.restoreAccount, { confirm: 'ONAYLIYORUM' })).rejects.toThrow('ACCOUNT_RELOGIN_REQUIRED');
    const restoreSessionId = await t.run((ctx) => ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 100_000 }));
    const reloggedClient = t.withIdentity({ subject: `${userId}|${restoreSessionId}` });
    await expect(reloggedClient.mutation(api.players.restoreAccount, { confirm: 'ONAYLIYORUM' })).resolves.toEqual({ restored: true });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(listingId))?.status).toBe('closed');
      expect((await ctx.db.get(vehicleId))?.deletionArchiveState).toBeUndefined();
      expect((await ctx.db.get(playerId))?.profileFrame).toBe('gold');
      expect((await ctx.db.get(playerId))?.equippedBadgeId).toBe('founder');
    });
  });

  it('refuses restore after the server deadline', async () => {
    const t = convexTest(schema, modules);
    let userId!: Id<'users'>;
    let playerId!: Id<'players'>;
    await t.run(async (ctx) => {
      userId = await ctx.db.insert('users', { email: 'expired-lifecycle@example.com' });
      playerId = await ctx.db.insert('players', playerDocument(userId, 'Expired'));
    });
    const client = t.withIdentity({ subject: userId });
    await client.mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
    await t.run(async (ctx) => ctx.db.patch(playerId, { deletionDeadlineAt: Date.now() - 1 }));
    const restoreSessionId = await t.run((ctx) => ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 100_000 }));
    await expect(t.withIdentity({ subject: `${userId}|${restoreSessionId}` }).mutation(api.players.restoreAccount, { confirm: 'ONAYLIYORUM' })).rejects.toThrow('süresi sona erdi');
  });

  it('cleans social counters, reputation aggregates and private account data', async () => {
    const t = convexTest(schema, modules);
    let deletedUserId!: Id<'users'>;
    let deletedPlayerId!: Id<'players'>;
    let followedPlayerId!: Id<'players'>;
    let personalListingId!: Id<'listings'>;
    let transactionId!: Id<'transactions'>;
    let vehicleId!: Id<'vehicles'>;
    let messageThreadId!: Id<'messageThreads'>;
    let authSessionId!: Id<'authSessions'>;

    await t.run(async (ctx) => {
      deletedUserId = await ctx.db.insert('users', { email: 'delete-me@example.com' });
      const followedUserId = await ctx.db.insert('users', { email: 'followed@example.com' });
      followedPlayerId = await ctx.db.insert('players', { ...playerDocument(followedUserId, 'Followed'), followerCount: 1, reputationRating: 5, reputationReviewCount: 1 });
      deletedPlayerId = await ctx.db.insert('players', { ...playerDocument(deletedUserId, 'Delete Me'), followingPlayerIds: [followedPlayerId] });
      await ctx.db.patch(followedPlayerId, { followingPlayerIds: [deletedPlayerId] });
      personalListingId = await ctx.db.insert('listings', {
        gameId: 'personal-delete-listing', vehicleGameId: 'personal-delete-vehicle', brand: 'Test', model: 'Privacy', trim: 'Base',
        year: 2025, mileage: 1, price: 1_000_000, location: 'İstanbul', sellerType: 'player', sellerId: deletedPlayerId,
        sellerName: 'Delete Me', sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı',
        description: 'Kişisel telefon bilgisi', mediaCount: 1, postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
      await ctx.db.insert('supportThreads', {
        playerId: deletedPlayerId, playerName: 'Delete Me', status: 'open',
        messages: [{ id: 'support-private', text: 'Kişisel destek içeriği', senderRole: 'player', sentAt: Date.now(), readByAdmin: false, readByPlayer: true }],
        createdAt: Date.now(), updatedAt: Date.now(),
      });
      transactionId = await ctx.db.insert('transactions', {
        listingGameId: 'deleted-review-listing', vehicleGameId: 'deleted-review-vehicle',
        buyerType: 'player', buyerId: followedPlayerId, buyerName: 'Followed', sellerType: 'player',
        sellerId: deletedPlayerId, sellerName: 'Delete Me', price: 500_000, source: 'listing', completedAt: Date.now(),
      });
      await ctx.db.insert('reviews', {
        transactionId, vehicleGameId: 'deleted-review-vehicle', reviewerId: deletedPlayerId,
        reviewerName: 'Delete Me', revieweeId: followedPlayerId, revieweeName: 'Followed',
        rating: 5, tagIds: [], createdAt: Date.now(),
      });
      await ctx.db.insert('rateLimits', { key: `${deletedPlayerId}:submitOffer`, count: 2, windowStart: Date.now() });
      await ctx.db.insert('brandPositions', { playerId: deletedPlayerId, brand: 'Aurin', quantity: 2, costBasis: 2_000, updatedAt: Date.now() });
      await ctx.db.insert('brandTrades', { playerId: deletedPlayerId, brand: 'Aurin', side: 'buy', quantity: 2,
        unitPrice: 1_000, gross: 2_000, fee: 5, net: 2_005, createdAt: Date.now() });
      vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'delete-archive-vehicle', brand: 'Test', model: 'Archive', trim: 'Base', year: 2024, mileage: 2,
        color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 500_000,
        lastSalePrice: 450_000, rarity: 'standard', ownerType: 'player', ownerId: deletedPlayerId, ownerName: 'Delete Me',
        ownershipHistory: [{ id: 'delete-own', ownerType: 'player', ownerId: deletedPlayerId, ownerName: 'Delete Me', acquiredAt: Date.now(), acquiredPrice: 450_000 }], createdAt: Date.now(),
      });
      messageThreadId = await ctx.db.insert('messageThreads', {
        participant1Id: deletedPlayerId, participant2Id: followedPlayerId, participant1Name: 'Delete Me', participant2Name: 'Followed',
        messages: [{ id: 'kept-message', presetId: 'hello', text: 'Merhaba', senderId: deletedPlayerId, senderName: 'Delete Me', sentAt: Date.now(), readByIds: [deletedPlayerId, followedPlayerId] }],
        createdAt: Date.now(), updatedAt: Date.now(),
      });
      authSessionId = await ctx.db.insert('authSessions', { userId: deletedUserId, expirationTime: Date.now() + 100_000 });
      await ctx.db.insert('adminWebSessions', { playerId: deletedPlayerId, authSessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 100_000 });
    });

    await t.withIdentity({ subject: deletedUserId }).mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
    await t.run(async (ctx) => ctx.db.patch(deletedPlayerId, { deletionDeadlineAt: Date.now() - 1 }));
    await t.mutation(internal.players.processSoftDeletions, {});
    // Pending trades/offers are closed in a separate bounded moderation chain
    // before anonymization can finish. Drain both scheduled chains.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await t.finishAllScheduledFunctions(() => {});
      const job = await t.run((ctx) => ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', deletedUserId)).unique());
      if (job?.status === 'completed') break;
    }
    const completedJobId = await t.run(async (ctx) => (await ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', deletedUserId)).unique())!._id);
    await expect(t.mutation(internal.players.processAccountDeletion, { jobId: completedJobId })).resolves.toBe(true);

    await t.run(async (ctx) => {
      expect((await ctx.db.get(deletedPlayerId))?.accountStatus).toBe('deleted');
      expect((await ctx.db.get(deletedPlayerId))?.displayName).toBe('Hesap kaldırıldı');
      expect((await ctx.db.get(followedPlayerId))?.followerCount).toBe(0);
      expect((await ctx.db.get(followedPlayerId))?.followingPlayerIds).toEqual([]);
      expect((await ctx.db.get(followedPlayerId))?.reputationReviewCount).toBe(0);
      expect((await ctx.db.get(followedPlayerId))?.reputationRating).toBe(0);
      expect((await ctx.db.get(personalListingId))?.description).toBeUndefined();
      expect((await ctx.db.get(personalListingId))?.mediaCount).toBe(0);
      expect(await ctx.db.query('supportThreads').collect()).toEqual([]);
      expect(await ctx.db.query('rateLimits').collect()).toEqual([]);
      expect(await ctx.db.query('brandPositions').collect()).toEqual([]);
      expect(await ctx.db.query('brandTrades').collect()).toEqual([]);
      const transaction = await ctx.db.get(transactionId);
      expect(transaction?.price).toBe(500_000);
      expect(transaction?.sellerName).toBe('Hesap kaldırıldı');
      const thread = await ctx.db.get(messageThreadId);
      expect(thread?.messages[0]?.text).toBe('Merhaba');
      expect(thread?.participant1Name).toBe('Hesap kaldırıldı');
      expect(thread?.messages[0]?.senderName).toBe('Hesap kaldırıldı');
      expect((await ctx.db.get(vehicleId))?.deletionArchiveState).toBe('pool');
      expect((await ctx.db.get(vehicleId))?.eligibleForReplenishment).toBe(true);
      expect(await ctx.db.get(authSessionId)).toBeNull();
      expect(await ctx.db.query('adminWebSessions').withIndex('by_player', (q) => q.eq('playerId', deletedPlayerId)).unique()).toBeNull();
      expect(await ctx.db.query('accountDeletionTombstones').collect()).toHaveLength(1);
    });
  });
});

describe('market fee', () => {
  it('takes the market commission from the seller and keeps it out of circulation', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const sellerUserId = await ctx.db.insert('users', { email: 'fee-seller@example.com' });
      const buyerUserId = await ctx.db.insert('users', { email: 'fee-buyer@example.com' });
      const sellerId = await ctx.db.insert('players', playerDocument(sellerUserId, 'FeeSeller'));
      const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'FeeBuyer'));
      const now = Date.now();
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'vehicle-fee', brand: 'Aurin', model: 'A4', trim: 'Advanced', year: 2024,
        mileage: 5_000, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1_000_000, lastSalePrice: 500_000, rarity: 'standard', ownerType: 'player',
        ownerId: sellerId, ownerName: 'FeeSeller',
        ownershipHistory: [{ id: 'own-fee', ownerType: 'player', ownerId: sellerId, ownerName: 'FeeSeller', acquiredAt: now, acquiredPrice: 500_000 }],
        createdAt: now,
      });
      const listingId = await ctx.db.insert('listings', {
        gameId: 'listing-fee', vehicleGameId: 'vehicle-fee', brand: 'Aurin', model: 'A4', trim: 'Advanced',
        year: 2024, mileage: 5_000, price: 1_000_000, location: 'İstanbul', sellerType: 'player',
        sellerId, sellerName: 'FeeSeller', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'blue', postedAtLabel: 'Şimdi', publishedAt: now,
      });

      const buyer = (await ctx.db.get(buyerId))!;
      const listing = (await ctx.db.get(listingId))!;
      const vehicle = (await ctx.db.get(vehicleId))!;
      await settleSale(ctx, { buyer, listing, vehicle, price: 1_000_000, source: 'listing' });

      // Alıcı tam fiyatı öder; satıcı %2 komisyon düşülmüş net tutarı alır.
      expect((await ctx.db.get(buyerId))?.balance).toBe(1_500_000);
      expect((await ctx.db.get(sellerId))?.balance).toBe(3_480_000);
      // Kesilen 20.000 ₺ hiçbir hesaba geçmez: toplam para arzı satış öncesine göre azalır.
      const totalAfter = ((await ctx.db.get(buyerId))!.balance) + ((await ctx.db.get(sellerId))!.balance);
      expect(totalAfter).toBe(5_000_000 - 20_000);
    });
  });
});

describe('listing publication fee', () => {
  it('keeps the first listings free and charges a capped fee afterwards', () => {
    // Ücretsiz kota dolana kadar bedel alınmaz.
    expect(listingFeeFor(0, 1_000_000)).toBe(0);
    expect(listingFeeFor(LISTING_FREE_QUOTA - 1, 1_000_000)).toBe(0);
    // Kota dolunca ilk ücretli ilanda fiyatın %0,75'i alınır (3.000.000 ₺ ilan → 22.500 ₺).
    expect(listingFeeFor(LISTING_FREE_QUOTA, 3_000_000)).toBe(22_500);
    // Çok ucuz ilanlarda taban bedel, çok pahalı ilanlarda mutlak tavan geçerlidir.
    expect(listingFeeFor(LISTING_FREE_QUOTA, 100_000)).toBe(2_500);
    expect(listingFeeFor(LISTING_FREE_QUOTA, 900_000_000)).toBe(100_000);
  });
});

describe('buy request criteria', () => {
  it('rejects impossible ranges and malformed numeric limits', () => {
    expect(() => assertBuyRequestCriteria({ minYear: 2025, maxYear: 2020 })).toThrow('Yıl aralığı');
    expect(() => assertBuyRequestCriteria({ minYear: 1800 })).toThrow('Minimum yıl');
    expect(() => assertBuyRequestCriteria({ maxMileage: -1 })).toThrow('Kilometre');
    expect(() => assertBuyRequestCriteria({ model: 'A5' })).toThrow('marka');
    expect(() => assertBuyRequestCriteria({ brand: 'Auron', model: 'A5', minYear: 2020, maxYear: 2026, maxMileage: 100_000 })).not.toThrow();
  });
});


describe('economy balancing', () => {
  it('sets weekly gallery upkeep by tier', () => {
    expect(galleryWeeklyUpkeep(5)).toBe(10_000);  // tier 1
    expect(galleryWeeklyUpkeep(20)).toBe(25_000); // tier 2
    expect(galleryWeeklyUpkeep(30)).toBe(50_000); // tier 3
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
    // Testler çekirdek ticaret matematiğini doğrular; seviye atlama nakit ödülü ve
    // başarım ödülü karışmasın diye oyuncular maksimum seviye ve tüm başarımlar açık başlar.
    xp: 6_000_000,
    level: 100,
    levelTitle: 'Efsane Galerici',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    // Başarım listesi koddan türetilir: yeni bir başarım eklendiğinde ticaret
    // testleri (beklenmedik ödül nakdi yüzünden) kırılmaz.
    achievements: ACHIEVEMENTS.map(({ id }) => ({ id, title: id, description: id, unlockedAt: '2026-01-01' })),
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
  };
}
