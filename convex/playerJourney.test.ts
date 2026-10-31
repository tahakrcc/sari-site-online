/// <reference types="vite/client" />
import { describe, expect, test, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { recordFirstListingAfterPurchase, recordFirstPurchase } from './lib/playerJourney';

describe('ilk alıştan sonraki yolculuk ölçümü', () => {
  test('ilk alış, ilk ilan ve ertesi gün dönüşü her oyuncu için bir kez sayar', async () => {
    vi.useFakeTimers();
    try {
      const boughtAt = Date.parse('2026-10-04T12:00:00Z');
      vi.setSystemTime(boughtAt);
      const t = convexTest(schema, modules);
      const { userId, playerId, transactionId } = await t.run(async ctx => {
        const userId = await ctx.db.insert('users', {});
        const playerId = await ctx.db.insert('players', {
          userId, username: 'journey', displayName: 'Oyuncu', role: 'player', avatarInitials: 'OY',
          city: 'Adana', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni Sürücü',
          reputationRating: 5, reputationReviewCount: 0, purchaseCount: 1, saleCount: 0,
          successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
          followingPlayerIds: [], achievements: [], profileFrame: 'standard',
          unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: boughtAt,
        });
        const transactionId = await ctx.db.insert('transactions', {
          listingGameId: 'journey-listing', vehicleGameId: 'journey-vehicle',
          buyerType: 'player', buyerId: playerId, buyerName: 'Oyuncu',
          sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem',
          price: 500_000, source: 'listing', completedAt: boughtAt,
        });
        await recordFirstPurchase(ctx, playerId, transactionId, boughtAt);
        await recordFirstPurchase(ctx, playerId, transactionId, boughtAt);
        await recordFirstListingAfterPurchase(ctx, playerId, boughtAt + 60_000);
        await recordFirstListingAfterPurchase(ctx, playerId, boughtAt + 120_000);
        return { userId, playerId, transactionId };
      });
      const player = t.withIdentity({ subject: userId });
      vi.setSystemTime(Date.parse('2026-10-05T12:00:00Z'));
      await player.mutation(api.playerJourney.recordOpen, {});
      await player.mutation(api.playerJourney.recordOpen, {});
      const result = await t.run(async ctx => ({
        journey: await ctx.db.query('playerJourney').withIndex('by_player', q => q.eq('playerId', playerId)).unique(),
        day: await ctx.db.query('journeyDaily').withIndex('by_day', q => q.eq('day', '2026-10-04')).unique(),
        transactions: await ctx.db.query('transactions').collect(),
      }));
      expect(result.journey?.nextDayReturnAt).toBe(Date.parse('2026-10-05T12:00:00Z'));
      expect(result.day).toMatchObject({ firstPurchases: 1, firstListings: 1, nextDayReturns: 1 });
      expect(result.transactions[0]._id).toBe(transactionId);
    } finally {
      vi.useRealTimers();
    }
  });
});
