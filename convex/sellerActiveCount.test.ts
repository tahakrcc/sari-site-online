/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('galeri aktif ilan sayısı', () => {
  it('ilk sayfanın ötesindeki ilanları ve filtreleri doğru sayar', async () => {
    const t = convexTest(schema, modules);
    const sellerId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Galeri', username: 'galeri_sayac', avatarInitials: 'GS', city: 'İstanbul', balance: 0,
        xp: 0, level: 25, levelTitle: 'Galeri', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      const base = {
        model: 'Model', trim: 'Base', year: 2025, mileage: 1, price: 1_000_000,
        sellerType: 'player' as const, sellerId: playerId, sellerName: 'Galeri', sellerRating: 5,
        fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', location: 'İstanbul',
        postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      };
      for (let index = 0; index < 25; index += 1) {
        await ctx.db.insert('listings', {
          ...base,
          gameId: `active-${index}`,
          vehicleGameId: `vehicle-${index}`,
          brand: index < 13 ? 'Marka A' : 'Marka B',
          status: 'active',
          rarity: index < 4 ? 'rare' : 'standard',
          consignedById: index < 3 ? playerId : undefined,
        });
      }
      await ctx.db.insert('listings', {
        ...base, gameId: 'closed', vehicleGameId: 'vehicle-closed', brand: 'Marka A', status: 'closed', rarity: 'rare',
      });
      return playerId;
    });

    expect(await t.query(api.listings.sellerActiveCount, { sellerId })).toBe(25);
    expect(await t.query(api.listings.sellerActiveCount, { sellerId, brand: 'Marka A' })).toBe(13);
    expect(await t.query(api.listings.sellerActiveCount, { sellerId, collection: 'rare' })).toBe(4);
    expect(await t.query(api.listings.sellerActiveCount, { sellerId, collection: 'consignment' })).toBe(3);
  });
});
