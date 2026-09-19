/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

const playerDefaults = {
  role: 'player' as const,
  avatarInitials: 'TK',
  city: 'Adana',
  balance: 20_000_000,
  xp: 0,
  level: 1,
  levelTitle: 'Yeni Sürücü',
  reputationRating: 5,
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
};

function vehicle(gameId: string, ownerId: string, ownerName: string) {
  return {
    gameId,
    brand: 'Test',
    model: 'Araç',
    trim: 'Standart',
    year: 2025,
    mileage: 1_000,
    color: 'Beyaz',
    colorName: 'Beyaz',
    fuel: 'Benzin',
    transmission: 'Otomatik',
    marketValue: 1_000_000,
    lastSalePrice: 1_000_000,
    rarity: 'standard',
    ownerType: 'player' as const,
    ownerId,
    ownerName,
    ownershipHistory: [],
    createdAt: Date.now(),
  };
}

describe('satın alma hazırlık kontrolü', () => {
  test('dolu galeri envanterini işlem başlamadan bildirir ve atomik satışı da engeller', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const buyerUserId = await ctx.db.insert('users', {});
      const buyerId = await ctx.db.insert('players', {
        ...playerDefaults,
        userId: buyerUserId,
        displayName: 'Dolu Galeri',
        username: 'dolu_galeri',
        gallery: {
          id: 'gallery-full',
          name: 'Dolu Galeri',
          slug: 'dolu-galeri',
          description: '',
          foundedAt: Date.now(),
          theme: 'classic',
        },
        createdAt: Date.now(),
      });
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicles', vehicle(`OWNED-${index}`, buyerId, 'Dolu Galeri'));
      }

      const sellerUserId = await ctx.db.insert('users', {});
      const sellerId = await ctx.db.insert('players', {
        ...playerDefaults,
        userId: sellerUserId,
        displayName: 'Satıcı',
        username: 'satici_test',
        createdAt: Date.now(),
      });
      const vehicleGameId = 'SALE-VEHICLE';
      await ctx.db.insert('vehicles', vehicle(vehicleGameId, sellerId, 'Satıcı'));
      const listingGameId = 'SALE-LISTING';
      await ctx.db.insert('listings', {
        gameId: listingGameId,
        vehicleGameId,
        brand: 'Test',
        model: 'Araç',
        trim: 'Standart',
        year: 2025,
        mileage: 1_000,
        price: 1_000_000,
        location: 'Adana',
        sellerType: 'player',
        sellerId,
        sellerName: 'Satıcı',
        sellerRating: 5,
        status: 'active',
        fuel: 'Benzin',
        transmission: 'Otomatik',
        color: 'Beyaz',
        postedAtLabel: 'Şimdi',
        publishedAt: Date.now(),
      });
      return { buyerUserId, buyerId, sellerId, listingGameId };
    });

    const buyer = t.withIdentity({ subject: data.buyerUserId });
    await expect(buyer.query(api.purchases.readiness, { listingGameId: data.listingGameId })).resolves.toMatchObject({
      canPurchase: false,
      reason: 'gallery_full',
      inventory: { used: 12, limit: 12, full: true },
    });
    await expect(buyer.mutation(api.purchases.purchaseListing, { listingGameId: data.listingGameId }))
      .rejects.toThrow('envanterin dolu');

    const state = await t.run(async (ctx) => ({
      buyer: await ctx.db.get(data.buyerId),
      listing: await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', data.listingGameId)).unique(),
      transactions: await ctx.db.query('transactions').collect(),
    }));
    expect(state.buyer?.balance).toBe(20_000_000);
    expect(state.listing?.status).toBe('active');
    expect(state.transactions).toHaveLength(0);
  });

  test('aktif ilandaki galeri aracı garaj kapasitesini tüketmez', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const buyerUserId = await ctx.db.insert('users', {});
      const buyerId = await ctx.db.insert('players', {
        ...playerDefaults,
        userId: buyerUserId,
        displayName: 'İlanlı Galeri',
        username: 'ilanli_galeri',
        gallery: {
          id: 'gallery-listed', name: 'İlanlı Galeri', slug: 'ilanli-galeri',
          description: '', foundedAt: Date.now(), theme: 'classic',
        },
        createdAt: Date.now(),
      });
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicles', {
          ...vehicle(`BUYER-${index}`, buyerId, 'İlanlı Galeri'),
          ownershipSummaryVersion: 1,
          garageCapacityVersion: 1,
          availabilityVersion: 1,
          availability: {
            activeListingGameId: index === 0 ? 'BUYER-ACTIVE-LISTING' : undefined,
            hasUnrepairedDamage: false,
            partsOnly: false,
            hasScrapHistory: false,
            updatedAt: Date.now(),
          },
        });
      }
      await ctx.db.insert('vehicleOwnershipSummaries', {
        playerId: buyerId,
        activeOwnedCount: 12,
        activeListedCount: 1,
        updatedAt: Date.now(),
      });

      const sellerUserId = await ctx.db.insert('users', {});
      const sellerId = await ctx.db.insert('players', {
        ...playerDefaults,
        userId: sellerUserId,
        displayName: 'Satıcı',
        username: 'ilanli_test_satici',
        createdAt: Date.now(),
      });
      const vehicleGameId = 'LISTED-CAPACITY-SALE-VEHICLE';
      const listingGameId = 'LISTED-CAPACITY-SALE-LISTING';
      await ctx.db.insert('vehicles', {
        ...vehicle(vehicleGameId, sellerId, 'Satıcı'),
        ownershipSummaryVersion: 1,
        garageCapacityVersion: 1,
        availabilityVersion: 1,
        availability: {
          activeListingGameId: listingGameId,
          hasUnrepairedDamage: false,
          partsOnly: false,
          hasScrapHistory: false,
          updatedAt: Date.now(),
        },
      });
      await ctx.db.insert('vehicleOwnershipSummaries', {
        playerId: sellerId,
        activeOwnedCount: 1,
        activeListedCount: 1,
        updatedAt: Date.now(),
      });
      await ctx.db.insert('listings', {
        gameId: listingGameId,
        vehicleGameId,
        brand: 'Test', model: 'Araç', trim: 'Standart', year: 2025, mileage: 1_000,
        price: 1_000_000, location: 'Adana', sellerType: 'player', sellerId,
        sellerName: 'Satıcı', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
      return { buyerUserId, buyerId, listingGameId };
    });

    const buyer = t.withIdentity({ subject: data.buyerUserId });
    await expect(buyer.query(api.purchases.readiness, { listingGameId: data.listingGameId })).resolves.toMatchObject({
      canPurchase: true,
      reason: 'ready',
      inventory: { used: 11, limit: 12, full: false },
    });
    await expect(buyer.mutation(api.purchases.purchaseListing, { listingGameId: data.listingGameId }))
      .resolves.toMatchObject({ vehicleGameId: 'LISTED-CAPACITY-SALE-VEHICLE' });

    const summary = await t.run((ctx) => ctx.db
      .query('vehicleOwnershipSummaries')
      .withIndex('by_playerId', (q) => q.eq('playerId', data.buyerId))
      .unique());
    expect(summary).toMatchObject({ activeOwnedCount: 13, activeListedCount: 1 });
  });
});
