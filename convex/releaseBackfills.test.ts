import { readSystemMetrics } from './lib/shardedMetrics';
/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('release backfill readiness', () => {
  it('marks readiness only after each required one-time job reaches its final page', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Arama Oyuncusu', username: 'arama_oyuncusu',
        avatarInitials: 'AO', city: 'İzmir', balance: 0, xp: 0, level: 1, levelTitle: 'Yeni',
        reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
        followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: 1,
        gallery: { id: 'legacy-gallery', name: 'Arama Galerisi', slug: 'arama-galerisi', description: '', foundedAt: 1, theme: 'default' },
      });
      await ctx.db.insert('listings', {
        gameId: 'BACKFILL-R25', vehicleGameId: 'BACKFILL-VEHICLE', brand: 'Yamaho',
        model: 'R25', trim: 'Standard', year: 2024, mileage: 0, price: 1,
        location: 'İzmir', sellerType: 'system', sellerId: 'system-market',
        sellerName: 'Sistem', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Manuel', color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: 1,
      });
    });
    const status = () => t.query(api.migrations.releaseBackfillStatus.status, {});
    expect((await status()).allReady).toBe(false);
    expect((await t.mutation(internal.migrations.backfillListingSearchTokens.run, {})).isDone).toBe(true);
    expect((await status()).listingSearchReadyAt).toBeGreaterThan(0);
    expect((await status()).allReady).toBe(false);
    expect((await t.mutation(internal.migrations.backfillVehicleSearchText.run, {})).isDone).toBe(true);
    expect((await status()).vehicleSearchReadyAt).toBeGreaterThan(0);
    expect((await status()).allReady).toBe(false);
    expect((await t.mutation(internal.migrations.backfillPlayerDirectorySearch.run, {})).done).toBe(true);
    expect((await status()).gallerySearchReadyAt).toBeGreaterThan(0);
    expect((await t.mutation(internal.migrations.backfillPlayerDirectoryCount.run, {})).done).toBe(true);
    expect((await t.mutation(internal.migrations.reconcileRefundedPromotions.run, {})).done).toBe(true);
    expect((await t.mutation(internal.marketBrandAggregations.startBackfill, {})).started).toBe(true);
    expect((await t.mutation(internal.migrations.backfillListingSellerBrandStats.run, {})).isDone).toBe(true);
    await t.finishAllScheduledFunctions(() => undefined);
    expect((await status()).allReady).toBe(true);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'BACKFILL-R25')).unique();
      expect(listing?.searchTokens).toContain('r25');
      const player = await ctx.db.query('players').first();
      expect(player?.directorySearchText).toContain('arama oyuncusu');
      expect(player?.gallerySearchText).toContain('arama galerisi');
      const metrics = await readSystemMetrics(ctx);
      expect(metrics?.directoryPlayerCount).toBe(1);
    });
  });

  it('does not mark listing search ready while a scheduled page is still pending', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let index = 0; index < 201; index += 1) {
        await ctx.db.insert('listings', {
          gameId: `BACKFILL-${index}`, vehicleGameId: `VEHICLE-${index}`,
          brand: 'Yamaho', model: 'R25', trim: 'Standard', year: 2024,
          mileage: 0, price: 1, location: 'İzmir', sellerType: 'system',
          sellerId: 'system-market', sellerName: 'Sistem', sellerRating: 5,
          status: 'active', fuel: 'Benzin', transmission: 'Manuel', color: 'Siyah',
          postedAtLabel: 'Şimdi', publishedAt: index,
        });
      }
    });
    const first = await t.mutation(internal.migrations.backfillListingSearchTokens.run, {});
    expect(first).toMatchObject({ scanned: 200, isDone: false });
    expect((await t.query(api.migrations.releaseBackfillStatus.status, {})).listingSearchReadyAt).toBeUndefined();
    await t.finishAllScheduledFunctions(() => undefined);
    expect((await t.query(api.migrations.releaseBackfillStatus.status, {})).listingSearchReadyAt).toBeGreaterThan(0);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'BACKFILL-200')).unique();
      expect(listing?.searchTokens).toContain('r25');
    });
  });
});
