/// <reference types="vite/client" />
import { describe, expect, test } from 'vitest';
import { convexTest } from 'convex-test';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { quickSellPrice } from '../shared/quickSell';

const playerDefaults = {
  role: 'player' as const, avatarInitials: 'TK', city: 'Adana', balance: 500_000,
  xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0,
  purchaseCount: 1, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
  followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
  unlockedProfileFrames: ['standard'], showcaseVehicleIds: ['QUICK-CAR'],
};

describe('garaj hızlı satış', () => {
  test('piyasa oranını ve son alış fiyatı sınırını uygular', () => {
    expect(quickSellPrice(2_000_000)).toBe(900_000);
    expect(quickSellPrice(2_000_000, 500_000)).toBe(475_000);
    expect(quickSellPrice(0)).toBe(0);
  });

  test('araç ve bakiye bir kez aktarılır, aynı araç piyasa değerinden listelenir', async () => {
    const now = Date.now();
    const t = convexTest(schema, modules);
    const ids = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', { ...playerDefaults, userId, username: 'seller', displayName: 'Satıcı', createdAt: now });
      const strangerUserId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', { ...playerDefaults, userId: strangerUserId, username: 'stranger', displayName: 'Başka Oyuncu', createdAt: now });
      await ctx.db.insert('vehicles', {
        gameId: 'QUICK-CAR', brand: 'Test', model: 'Araç', trim: 'Standart', year: 2025,
        mileage: 10_000, color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 2_000_000, lastSalePrice: 1_500_000, rarity: 'standard', ownerType: 'player',
        ownerId: playerId, ownerName: 'Satıcı', ownershipHistory: [
          { id: 'previous', ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now - 20_000, acquiredPrice: 1_500_000, releasedAt: now - 10_000 },
          { id: 'current', ownerType: 'player', ownerId: playerId, ownerName: 'Satıcı', acquiredAt: now - 10_000, acquiredPrice: 1_500_000 },
        ], createdAt: now,
      });
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: 'QUICK-CAR', enginePercent: 90, transmissionPercent: 90,
        bodyPercent: 90, overallPercent: 90, paintedParts: [], replacedParts: [],
        damageRecord: 0, airbagStatus: 'original', mileageVerified: true,
      });
      return { userId, strangerUserId, playerId };
    });
    const seller = t.withIdentity({ subject: ids.userId });
    const stranger = t.withIdentity({ subject: ids.strangerUserId });
    expect(await stranger.query(api.quickSell.quote, { vehicleGameId: 'QUICK-CAR', now })).toBeNull();
    const quote = await seller.query(api.quickSell.quote, { vehicleGameId: 'QUICK-CAR', now });
    expect(quote).toMatchObject({ amount: 900_000, marketValue: 2_000_000, blockedReason: null });
    await expect(stranger.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 900_000, expectedMarketValue: 2_000_000 })).rejects.toThrow();
    await expect(seller.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 850_000, expectedMarketValue: 2_000_000 })).rejects.toThrow('Teklif değişti');
    const result = await seller.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 900_000, expectedMarketValue: 2_000_000 });
    expect(result.price).toBe(900_000);
    const state = await t.run(async ctx => ({
      player: await ctx.db.get(ids.playerId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'QUICK-CAR')).unique(),
      listing: await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', result.listingGameId)).unique(),
      transactions: await ctx.db.query('transactions').collect(),
    }));
    expect(state.player?.balance).toBe(1_400_000);
    expect(state.player?.showcaseVehicleIds).not.toContain('QUICK-CAR');
    expect(state.player?.saleCount).toBe(0);
    expect(state.vehicle?.ownerId).toBe('system-market');
    expect(state.listing).toMatchObject({ vehicleGameId: 'QUICK-CAR', sellerId: 'system-market', status: 'active', price: 2_000_000 });
    expect(state.transactions).toHaveLength(1);
    expect(state.transactions[0].source).toBe('quick_sale');
    await expect(seller.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 900_000, expectedMarketValue: 2_000_000 })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(1);
  });

  test('aktif ilandaki ve hasarlı araçları reddeder', async () => {
    const now = Date.now();
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const id = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', { ...playerDefaults, userId: id, username: 'seller', displayName: 'Satıcı', createdAt: now });
      await ctx.db.insert('vehicles', {
        gameId: 'QUICK-CAR', brand: 'Test', model: 'Araç', trim: 'Standart', year: 2025,
        mileage: 10_000, color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 2_000_000, lastSalePrice: 1_500_000, rarity: 'standard', ownerType: 'player',
        ownerId: playerId, ownerName: 'Satıcı', ownershipHistory: [], createdAt: now,
      });
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: 'QUICK-CAR', enginePercent: 90, transmissionPercent: 90,
        bodyPercent: 90, overallPercent: 90, paintedParts: [], replacedParts: [], damagedParts: ['hood'],
        damageRecord: 0, airbagStatus: 'original', mileageVerified: true,
      });
      return id;
    });
    const seller = t.withIdentity({ subject: userId });
    expect((await seller.query(api.quickSell.quote, { vehicleGameId: 'QUICK-CAR', now }))?.blockedReason).toContain('Hasarlı');
    await expect(seller.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 900_000, expectedMarketValue: 2_000_000 })).rejects.toThrow('Hasarlı');
    await t.run(async ctx => {
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'QUICK-CAR')).unique();
      if (!condition) throw new Error('Test kondisyonu bulunamadı.');
      await ctx.db.patch(condition._id, { damagedParts: [] });
      await ctx.db.insert('listings', {
        gameId: 'PLAYER-LISTING', vehicleGameId: 'QUICK-CAR', brand: 'Test', model: 'Araç', trim: 'Standart',
        year: 2025, mileage: 10_000, price: 2_000_000, location: 'Adana', sellerType: 'player',
        sellerId: (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'QUICK-CAR')).unique())!.ownerId,
        sellerName: 'Satıcı', sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
        color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: now,
      });
    });
    expect((await seller.query(api.quickSell.quote, { vehicleGameId: 'QUICK-CAR', now }))?.blockedReason).toContain('ilanını kaldır');
    await expect(seller.mutation(api.quickSell.accept, { vehicleGameId: 'QUICK-CAR', expectedAmount: 900_000, expectedMarketValue: 2_000_000 })).rejects.toThrow('ilanı kaldır');
  });
});
