/// <reference types="vite/client" />
import { describe, expect, test, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { systemBuyoutPrice, systemSourceAcquisitionPrice, SYSTEM_BUYOUT_WAIT_MS } from '../shared/systemBuyout';

const playerDefaults = {
  role: 'player' as const, avatarInitials: 'TK', city: 'Adana', balance: 500_000,
  xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0,
  purchaseCount: 1, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
  followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
  unlockedProfileFrames: ['standard'], showcaseVehicleIds: [],
};

describe('sistem ilk satış teklifi', () => {
  test('ilan fiyatı şişirilse bile piyasa ve kondisyona göre teklif verir', () => {
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 90 })).toBe(850_000);
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 60, repairCost: 50_000 })).toBe(545_000);
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 90, damageClass: 'total_loss' })).toBe(0);
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 90 }, 600_000)).toBe(570_000);
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 90 }, undefined, 115)).toBe(1_150_000);
    expect(systemBuyoutPrice(1_000_000, { overallPercent: 90 }, 600_000, 115)).toBe(570_000);
    expect(systemSourceAcquisitionPrice([
      { ownerType: 'system', acquiredPrice: 0 }, { ownerType: 'player', acquiredPrice: 600_000 },
    ])).toBe(600_000);
    expect(systemSourceAcquisitionPrice([
      { ownerType: 'player', acquiredPrice: 500_000 }, { ownerType: 'player', acquiredPrice: 600_000 },
    ])).toBeUndefined();
  });

  test('bekleme, fiyat onayı, sahiplik ve tek satış sınırını atomik uygular', async () => {
    vi.useFakeTimers();
    try {
      const now = Date.now();
      const t = convexTest(schema, modules);
      const ids = await t.run(async (ctx) => {
        const userId = await ctx.db.insert('users', {});
        const playerId = await ctx.db.insert('players', {
          ...playerDefaults, userId, username: 'seller', displayName: 'Satıcı', createdAt: now,
        });
        const strangerUserId = await ctx.db.insert('users', {});
        await ctx.db.insert('players', {
          ...playerDefaults, userId: strangerUserId, username: 'stranger', displayName: 'Başka Oyuncu', createdAt: now,
        });
        await ctx.db.insert('vehicles', {
          gameId: 'BUYOUT-CAR', brand: 'Test', model: 'Araç', trim: 'Standart', year: 2025,
          mileage: 10_000, color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 1_000_000, lastSalePrice: 700_000, rarity: 'standard', ownerType: 'player',
          ownerId: playerId, ownerName: 'Satıcı', ownershipHistory: [], createdAt: now,
        });
        await ctx.db.insert('vehicleConditions', {
          vehicleGameId: 'BUYOUT-CAR', enginePercent: 90, transmissionPercent: 90,
          bodyPercent: 90, overallPercent: 90, paintedParts: [], replacedParts: [],
          damageRecord: 0, airbagStatus: 'original', mileageVerified: true,
        });
        await ctx.db.insert('listings', {
          gameId: 'BUYOUT-LISTING', vehicleGameId: 'BUYOUT-CAR', brand: 'Test', model: 'Araç',
          trim: 'Standart', year: 2025, mileage: 10_000, price: 20_000_000, location: 'Adana',
          sellerType: 'player', sellerId: playerId, sellerName: 'Satıcı', sellerRating: 5,
          status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Beyaz',
          postedAtLabel: 'Şimdi', publishedAt: now,
        });
        return { userId, strangerUserId, playerId };
      });
      const seller = t.withIdentity({ subject: ids.userId });
      const stranger = t.withIdentity({ subject: ids.strangerUserId });
      const args = { listingGameId: 'BUYOUT-LISTING', expectedAmount: 850_000 };
      expect(await seller.query(api.systemBuyout.quote, { listingGameId: args.listingGameId })).toMatchObject({
        amount: 850_000, askingPrice: 20_000_000, marketValue: 1_000_000,
      });
      expect(await stranger.query(api.systemBuyout.quote, { listingGameId: args.listingGameId })).toBeNull();
      await expect(seller.mutation(api.systemBuyout.accept, args)).rejects.toThrow('henüz hazır');
      vi.setSystemTime(now + SYSTEM_BUYOUT_WAIT_MS);
      await expect(seller.mutation(api.systemBuyout.accept, { ...args, expectedAmount: 20_000_000 })).rejects.toThrow('Teklif değişti');
      await expect(stranger.mutation(api.systemBuyout.accept, args)).rejects.toThrow();
      const result = await seller.mutation(api.systemBuyout.accept, args);
      expect(result.price).toBe(850_000);
      const state = await t.run(async (ctx) => ({
        player: await ctx.db.get(ids.playerId),
        vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'BUYOUT-CAR')).unique(),
        listing: await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique(),
        transactions: await ctx.db.query('transactions').collect(),
        celebrations: await ctx.db.query('saleCelebrations').collect(),
      }));
      expect(state.player?.balance).toBe(1_350_000);
      expect(state.vehicle?.ownerId).toBe('system-market');
      expect(state.listing?.status).toBe('closed');
      expect(state.transactions).toHaveLength(1);
      expect(state.celebrations).toHaveLength(1);
      await expect(seller.mutation(api.systemBuyout.accept, args)).rejects.toThrow();
      expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
