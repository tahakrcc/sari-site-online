import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from '../schema';
import { Id } from '../_generated/dataModel';
import { api } from '../_generated/api';
import { modules } from '../test.setup';
import { assertVehicleAvailable } from './vehicleAvailability';
import { hasInspectionAccess } from './inspectionAccess';
import { levelFromXp, unlockedFramesForLevel, xpRequiredForLevel } from './leveling';
import { assertAmount } from './validate';
import { xpPatch } from './xp';
import { settleDirectSale, settleSale } from './trade';
import { galleryTrustScore, galleryTier, showcaseSlots } from './gallery';
import { GALLERY_CONTEST_REWARDS, getContestWeek } from './contest';
import { LISTING_FREE_QUOTA, listingFeeFor } from '../listings';
import { ACHIEVEMENTS } from './achievements';
import { settleAuctionDoc } from './auctionSettle';
import { assertBuyRequestCriteria, buyRequestExpiry } from '../buyRequests';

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

  it('limits weekly gallery cash prizes to the first three places', () => {
    expect(GALLERY_CONTEST_REWARDS.map((reward) => reward.rank)).toEqual([1, 2, 3]);
    expect(GALLERY_CONTEST_REWARDS.map((reward) => reward.amount)).toEqual([250_000, 125_000, 75_000]);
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

      // 1.000.000 ₺ satış: galeri komisyonu %10 → 100.000 galeriye, 900.000 asıl sahibe.
      // Asıl sahibin payından ayrıca %2 piyasa komisyonu (18.000) kesilir → net 882.000.
      expect((await ctx.db.get(buyerId))?.balance).toBe(1_500_000);
      expect((await ctx.db.get(ownerId))?.balance).toBe(3_382_000);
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

describe('auction settlement safeguards', () => {
  it('rechecks gallery inventory capacity before transferring the winning vehicle', async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const winnerUserId = await ctx.db.insert('users', { email: 'full-gallery@example.com' });
      const winnerId = await ctx.db.insert('players', {
        ...playerDocument(winnerUserId, 'Full Gallery'),
        level: 8,
        gallery: {
          id: 'gallery-full', name: 'Full Gallery', slug: 'full-gallery', description: '',
          foundedAt: Date.now(), theme: 'classic',
        },
        reservedBalance: 800_000,
      });
      const now = Date.now();
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicles', {
          gameId: `gallery-owned-${index}`, brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
          mileage: index, color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 500_000, lastSalePrice: 500_000, rarity: 'standard', ownerType: 'player',
          ownerId: winnerId, ownerName: 'Full Gallery', ownershipHistory: [], createdAt: now,
        });
      }
      const auctionVehicleId = await ctx.db.insert('vehicles', {
        gameId: 'auction-capacity-car', brand: 'Nord', model: 'XR', trim: 'GT', year: 2026,
        mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Hibrit', transmission: 'Otomatik',
        marketValue: 800_000, lastSalePrice: 700_000, rarity: 'rare', ownerType: 'system',
        ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: [], createdAt: now,
      });
      const auctionId = await ctx.db.insert('auctions', {
        gameId: 'auction-capacity', vehicleGameId: 'auction-capacity-car', sellerType: 'system',
        sellerId: 'system-market', sellerName: 'Sistem Pazarı', startingPrice: 700_000,
        minimumIncrement: 10_000, startsAt: now - 10_000, endsAt: now - 1,
        status: 'active', bids: [{ id: 'bid-capacity', bidderId: winnerId, bidderName: 'Full Gallery', amount: 800_000, placedAt: now - 5_000 }],
      });

      const auction = (await ctx.db.get(auctionId))!;
      await settleAuctionDoc(ctx, auction, now);

      expect((await ctx.db.get(auctionId))?.status).toBe('ended');
      expect((await ctx.db.get(auctionId))?.winnerId).toBeUndefined();
      expect((await ctx.db.get(auctionVehicleId))?.ownerId).toBe('system-market');
      expect((await ctx.db.get(winnerId))?.reservedBalance).toBe(0);
    });
  });
});

describe('account deletion integrity', () => {
  it('cleans social counters, reputation aggregates and active auction holds', async () => {
    const t = convexTest(schema, modules);
    let deletedUserId!: Id<'users'>;
    let deletedPlayerId!: Id<'players'>;
    let followedPlayerId!: Id<'players'>;
    let bidderId!: Id<'players'>;
    let auctionId!: Id<'auctions'>;

    await t.run(async (ctx) => {
      deletedUserId = await ctx.db.insert('users', { email: 'delete-me@example.com' });
      const followedUserId = await ctx.db.insert('users', { email: 'followed@example.com' });
      const bidderUserId = await ctx.db.insert('users', { email: 'held-bidder@example.com' });
      followedPlayerId = await ctx.db.insert('players', { ...playerDocument(followedUserId, 'Followed'), followerCount: 1, reputationRating: 5, reputationReviewCount: 1 });
      bidderId = await ctx.db.insert('players', { ...playerDocument(bidderUserId, 'Held Bidder'), reservedBalance: 500_000 });
      deletedPlayerId = await ctx.db.insert('players', { ...playerDocument(deletedUserId, 'Delete Me'), followingPlayerIds: [followedPlayerId] });
      await ctx.db.patch(followedPlayerId, { followingPlayerIds: [deletedPlayerId] });
      const transactionId = await ctx.db.insert('transactions', {
        listingGameId: 'deleted-review-listing', vehicleGameId: 'deleted-review-vehicle',
        buyerType: 'player', buyerId: followedPlayerId, buyerName: 'Followed', sellerType: 'player',
        sellerId: deletedPlayerId, sellerName: 'Delete Me', price: 500_000, source: 'listing', completedAt: Date.now(),
      });
      await ctx.db.insert('reviews', {
        transactionId, vehicleGameId: 'deleted-review-vehicle', reviewerId: deletedPlayerId,
        reviewerName: 'Delete Me', revieweeId: followedPlayerId, revieweeName: 'Followed',
        rating: 5, tagIds: [], createdAt: Date.now(),
      });
      auctionId = await ctx.db.insert('auctions', {
        gameId: 'deleted-seller-auction', vehicleGameId: 'deleted-auction-vehicle', sellerType: 'player',
        sellerId: deletedPlayerId, sellerName: 'Delete Me', startingPrice: 400_000, minimumIncrement: 10_000,
        startsAt: Date.now() - 1_000, endsAt: Date.now() + 10_000, status: 'active',
        bids: [{ id: 'held-bid', bidderId, bidderName: 'Held Bidder', amount: 500_000, placedAt: Date.now() }],
      });
      await ctx.db.insert('rateLimits', { key: `${deletedPlayerId}:submitOffer`, count: 2, windowStart: Date.now() });
    });

    await t.withIdentity({ subject: deletedUserId }).mutation(api.players.deleteAccount, {});

    await t.run(async (ctx) => {
      expect(await ctx.db.get(deletedPlayerId)).toBeNull();
      expect((await ctx.db.get(followedPlayerId))?.followerCount).toBe(0);
      expect((await ctx.db.get(followedPlayerId))?.followingPlayerIds).toEqual([]);
      expect((await ctx.db.get(followedPlayerId))?.reputationReviewCount).toBe(0);
      expect((await ctx.db.get(followedPlayerId))?.reputationRating).toBe(0);
      expect((await ctx.db.get(bidderId))?.reservedBalance).toBe(0);
      expect((await ctx.db.get(auctionId))?.status).toBe('ended');
      expect(await ctx.db.query('rateLimits').collect()).toEqual([]);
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
    // Kota dolunca ilk ücretli ilanda fiyatın %1.5'i alınır (3.000.000 ₺ ilan → 45.000 ₺).
    expect(listingFeeFor(LISTING_FREE_QUOTA, 3_000_000)).toBe(45_000);
    // Çok ucuz ilanlarda taban bedel (5.000 ₺), çok pahalı ilanlarda mutlak tavan (250.000 ₺) geçerlidir.
    expect(listingFeeFor(LISTING_FREE_QUOTA, 100_000)).toBe(5_000);
    expect(listingFeeFor(LISTING_FREE_QUOTA, 900_000_000)).toBe(250_000);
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
