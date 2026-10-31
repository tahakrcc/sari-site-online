import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';
import { api } from './_generated/api';
import { withHistoryTriggers } from './functions';
import { readGalleryHistory, syncGalleryHistory } from './lib/galleryHistory';
import type { Id } from './_generated/dataModel';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2026, 9, 10, 12)); });
afterEach(() => vi.useRealTimers());

const DAY = 86400000;
const NOW = Date.UTC(2026, 9, 10);
const backfill = makeFunctionReference<'mutation', Record<string, never>, boolean>('migrations/backfillGalleryHistory:run');
function player(userId: Id<'users'>, name: string) {
  return {
    userId, displayName: name, username: name, role: 'player' as const, avatarInitials: 'GG', city: 'İstanbul',
    balance: 1000000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW,
    gallery: { id: name, name, slug: name, description: '', foundedAt: NOW, theme: 'classic' },
  };
}
function sale(sellerId: string, completedAt: number, price = 100) {
  return {
    listingGameId: 'sale', vehicleGameId: 'car', buyerType: 'player' as const, buyerId: 'buyer', buyerName: 'Buyer',
    sellerType: 'player' as const, sellerId, sellerName: 'Seller', price, source: 'listing' as const,
    vehicleBrand: 'Aurin', vehicleTitle: 'Aurin A4', listingPublishedAt: completedAt - 2 * DAY, completedAt,
  };
}

describe('complete gallery history', () => {
  test('counts over 250 sales/offers/deals and handles exact calendar boundaries without a raw history scan', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', player(userId, 'history'));
      const otherUser = await ctx.db.insert('users', {});
      const otherId = await ctx.db.insert('players', player(otherUser, 'other'));
      for (let i = 0; i < 310; i++) {
        await ctx.db.insert('transactions', sale(ownerId, NOW - 2 * DAY + i));
        await ctx.db.insert('offers', {
          listingGameId: 'sale', vehicleGameId: 'car', buyerId: otherId, buyerName: 'Other', sellerType: 'player', sellerId: ownerId,
          sellerName: 'Owner', askingPrice: 100, amount: 100, status: i < 155 ? 'accepted' : 'rejected', events: [], createdAt: i, updatedAt: i,
        });
        await ctx.db.insert('galleryDeals', {
          galleryOwnerId: ownerId, galleryName: 'Owner', sellerId: otherId, sellerName: 'Other', vehicleGameId: 'car', mode: 'outright',
          initiatedBy: 'seller', price: 100, status: i < 10 ? 'pending' : 'accepted', createdAt: i, updatedAt: i,
          events: i < 10 ? [] : [{ id: `${i}`, type: 'accepted', actorName: 'Owner', createdAt: i + 3600000 }],
        });
      }
      await ctx.db.insert('transactions', sale(ownerId, NOW - 6 * DAY)); // first included day for seven-day revenue
      await ctx.db.insert('transactions', sale(ownerId, NOW - 6 * DAY - 1)); // only thirty-day revenue
      await ctx.db.insert('transactions', sale(ownerId, NOW - 29 * DAY));
      await ctx.db.insert('transactions', sale(ownerId, NOW - 29 * DAY - 1)); // excluded from both
      await ctx.db.insert('transactions', sale(ownerId, NOW + DAY)); // next day is excluded
      await ctx.db.insert('transactions', { ...sale(otherId, NOW), galleryId: ownerId, commission: 7 });
      return { userId, ownerId, otherId };
    });
    const before = await t.withIdentity({ subject: ids.userId }).query(api.galleryDashboard.overview, { includeCandidates: false, refreshKey: '2026-10-10' });
    expect(before?.historyMetricsReady).toBe(false);
    await t.mutation(backfill, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const result = await t.withIdentity({ subject: ids.userId }).query(api.galleryDashboard.overview, { includeCandidates: false, refreshKey: '2026-10-10' });
    expect(result).toMatchObject({ historyMetricsReady: true, metrics: {
      sevenDayRevenue: 31107, thirtyDayRevenue: 31307, recentCommission: 7,
      pendingDeals: 10, conversionRate: 0.5, averageSaleDays: 2, averageResponseHours: 1,
    } });
    expect(result?.gallery.specialties).toEqual([{ brand: 'Aurin', sales: 316, unlocked: true }]);
    expect(result?.recentSales).toHaveLength(5);
    await t.mutation(backfill, {}); // completed replay must not double count
    expect((await t.run(ctx => readGalleryHistory(ctx, ids.ownerId, NOW))).sevenDayRevenue).toBe(31107);
    expect((await t.run(ctx => readGalleryHistory(ctx, ids.otherId, NOW))).sevenDayRevenue).toBe(100);
  });

  test('live changes, deletion and replay during backfill stay consistent; source rollback rolls back aggregates', async () => {
    const t = convexTest(schema, modules);
    const rawId = await t.run(ctx => ctx.db.insert('transactions', sale('old-owner', NOW)));
    await t.run(async raw => {
      const ctx = withHistoryTriggers(raw);
      await ctx.db.patch(rawId, { sellerId: 'new-owner', price: 250 });
      const doc = (await ctx.db.get(rawId))!;
      await syncGalleryHistory(ctx, 'transactions', null, doc);
      await syncGalleryHistory(ctx, 'transactions', null, doc);
      expect((await readGalleryHistory(ctx, 'old-owner', NOW)).sevenDayRevenue).toBe(0);
      expect((await readGalleryHistory(ctx, 'new-owner', NOW)).sevenDayRevenue).toBe(250);
    });
    await expect(t.run(async raw => {
      const ctx = withHistoryTriggers(raw);
      await ctx.db.patch(rawId, { price: 999 });
      throw new Error('abort');
    })).rejects.toThrow('abort');
    expect((await t.run(ctx => readGalleryHistory(ctx, 'new-owner', NOW))).sevenDayRevenue).toBe(250);
    await t.run(async raw => { await withHistoryTriggers(raw).db.delete(rawId); });
    await t.mutation(backfill, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.run(ctx => readGalleryHistory(ctx, 'new-owner', NOW))).specialties).toEqual([]);
    expect((await t.run(ctx => readGalleryHistory(ctx, 'new-owner', NOW))).sevenDayRevenue).toBe(0);
  });
});
