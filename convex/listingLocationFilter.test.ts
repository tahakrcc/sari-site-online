/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('ilan konum filtresi', () => {
  it('il ve ilçe adını yalnızca konum alanında arar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'konum@example.com' });
      const sellerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Konum Testi', username: 'konum_testi', avatarInitials: 'KT', city: 'Adana', balance: 0,
        xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      const base = {
        brand: 'Test', model: 'Car', trim: 'Base', year: 2025, mileage: 1, price: 1_000_000,
        sellerType: 'player' as const, sellerId, sellerName: 'Konum Testi', sellerRating: 5, status: 'active' as const,
        fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      };
      await ctx.db.insert('listings', { ...base, gameId: 'adana-ceyhan', vehicleGameId: 'vehicle-1', location: 'Adana, Ceyhan' });
      await ctx.db.insert('listings', { ...base, gameId: 'ankara-cankaya', vehicleGameId: 'vehicle-2', location: 'Ankara, Çankaya', model: 'Ceyhan' });
    });

    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Adana' })).toBe(1);
    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Ceyhan' })).toBe(1);
    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Ankara' })).toBe(1);
  });
});
