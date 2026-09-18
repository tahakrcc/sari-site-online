import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('araç günlük kullanım döngüsü', () => {
  test('vitrindeki aracın kilometresi artmaz ve kaza kaydı oluşmaz', async () => {
    const t = convexTest(schema, modules);
    const { showcasedId, regularId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'oyuncu', city: 'İstanbul', balance: 0,
        xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default',
        unlockedProfileFrames: ['default'], showcaseVehicleIds: ['SHOWCASE-1'], avatarInitials: 'OY', createdAt: Date.now(),
      });
      const base = {
        brand: 'Test', model: 'Araç', trim: 'Standart', year: 2025, mileage: 10_000,
        color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1_000_000,
        lastSalePrice: 1_000_000, rarity: 'standard', ownerType: 'player' as const, ownerId: playerId,
        ownerName: 'Oyuncu', ownershipHistory: [], createdAt: Date.now(),
      };
      const showcasedId = await ctx.db.insert('vehicles', { ...base, gameId: 'SHOWCASE-1' });
      const regularId = await ctx.db.insert('vehicles', { ...base, gameId: 'REGULAR-1' });
      return { showcasedId, regularId };
    });

    await t.mutation(internal.lib.vehicleLifecycle.simulateDailyUsage, {});

    const result = await t.run(async (ctx) => ({
      showcased: await ctx.db.get(showcasedId),
      regular: await ctx.db.get(regularId),
      accidents: await ctx.db.query('vehicleEvents').collect(),
    }));
    expect(result.showcased?.mileage).toBe(10_000);
    expect(result.regular?.mileage).toBeGreaterThan(10_000);
    expect(result.accidents.filter((event) => event.vehicleGameId === 'SHOWCASE-1')).toHaveLength(0);
  });
});
