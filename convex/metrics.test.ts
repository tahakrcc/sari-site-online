import { readSystemMetrics, readDailyMetrics } from './lib/shardedMetrics';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import {
  adjustGalleryActiveListingStats,
  adjustSystemMetrics,
  insertVehicleWithMetrics,
  insertTransactionWithMetrics,
  patchPlayerWithMetrics,
  recordGalleryDealOutcome,
  recordStorePurchaseMetrics,
  recordVehicleOwnerTypeChange,
} from './lib/metrics';
import schema from './schema';
import { modules } from './test.setup';
import { availableBalance } from './lib/balance';
import { UNLIMITED_MONEY_VALUE } from '../shared/economyPrivileges';

const runMetricsBackfill = makeFunctionReference<
  'mutation',
  { reset?: boolean },
  { phase: 'players' | 'listings' | 'vehicles' | 'transactions' | 'reports' | 'galleries' | 'listingFavorites' | 'done'; processed: number; done: boolean }
>('migrations/backfillOperationalMetrics:run');

const playerFields = (userId: Id<'users'>, username: string) => ({
  userId,
  role: 'player' as const,
  displayName: username,
  username,
  avatarInitials: 'MT',
  city: 'İstanbul',
  balance: 1_000_000,
  xp: 0,
  level: 1,
  levelTitle: 'Yeni',
  reputationRating: 0,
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
  createdAt: 1_700_000_000_000,
});

const listingFields = (gameId: string, sellerId: string) => ({
  gameId,
  vehicleGameId: `vehicle-${gameId}`,
  brand: 'Aurin',
  model: 'A4',
  trim: 'Premium',
  year: 2025,
  mileage: 10_000,
  price: 1_500_000,
  location: 'İstanbul',
  sellerType: 'player' as const,
  sellerId,
  sellerName: 'Satıcı',
  sellerRating: 5,
  status: 'active' as const,
  fuel: 'Benzin',
  transmission: 'Otomatik',
  color: 'Sarı',
  postedAtLabel: 'Şimdi',
  publishedAt: 1_700_000_000_000,
});

describe('operational metrics', () => {
  it('keeps the listing favorite counter in sync with toggleFavorite', async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'metrics-favorite@example.com' });
      const playerId = await ctx.db.insert('players', playerFields(userId, 'metrics_favorite'));
      await ctx.db.insert('listings', listingFields('metrics-listing', playerId));
      return { userId };
    });
    const actor = t.withIdentity({ subject: fixture.userId });

    await actor.mutation(api.watchlist.toggleFavorite, { listingGameId: 'metrics-listing' });
    await t.run(async (ctx) => {
      const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', 'metrics-listing')).unique();
      expect(stats?.favoriteCount).toBe(1);
    });

    await actor.mutation(api.watchlist.toggleFavorite, { listingGameId: 'metrics-listing' });
    await t.run(async (ctx) => {
      const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', 'metrics-listing')).unique();
      expect(stats?.favoriteCount).toBe(0);
    });
  });

  it('updates global, daily and gallery totals with a transaction', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'metrics-gallery@example.com' });
      const galleryOwnerId = await ctx.db.insert('players', {
        ...playerFields(userId, 'metrics_gallery'),
        gallery: {
          id: 'gallery-metrics',
          name: 'Metrik Galeri',
          slug: 'metrik-galeri',
          description: 'Test',
          foundedAt: 1_700_000_000_000,
          theme: 'yellow',
        },
      });
      await insertTransactionWithMetrics(ctx, {
        listingGameId: 'metrics-sale',
        vehicleGameId: 'metrics-vehicle',
        buyerType: 'player',
        buyerId: 'buyer',
        buyerName: 'Alıcı',
        sellerType: 'player',
        sellerId: galleryOwnerId,
        sellerName: 'Satıcı',
        price: 2_000_000,
        source: 'consignment',
        commission: 100_000,
        galleryId: galleryOwnerId,
        completedAt: 1_700_000_000_000,
      });
    });

    await t.run(async (ctx) => {
      const system = await readSystemMetrics(ctx);
      const daily = [await readDailyMetrics(ctx, '2023-11-15')];
      const gallery = await ctx.db.query('galleryStats').collect();
      expect(system).toMatchObject({ transactionsTotal: 1, totalTradeVolume: 2_000_000 });
      expect(daily).toHaveLength(1);
      expect(daily[0]).toMatchObject({ transactionCount: 1, transactionVolume: 2_000_000, galleryCommission: 100_000 });
      expect(gallery[0]).toMatchObject({ totalSalesCount: 1, totalRevenue: 2_000_000, totalCommission: 100_000 });
    });
  });

  it('records completed vehicle sales for both the brand and overall market signal', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const vehicle = {
        gameId: 'market-signal-vehicle', brand: 'Aurin', model: 'A4', trim: 'Premium', year: 2025,
        mileage: 10_000, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1_000_000, lastSalePrice: 1_000_000, rarity: 'standard' as const, ownerType: 'system' as const,
        ownerId: 'system', ownerName: 'Sistem', ownershipHistory: [], createdAt: 1_700_000_000_000,
      };
      await insertVehicleWithMetrics(ctx, vehicle);
      await insertTransactionWithMetrics(ctx, {
        listingGameId: 'market-signal-listing', vehicleGameId: vehicle.gameId,
        buyerType: 'player', buyerId: 'buyer', buyerName: 'Alıcı',
        sellerType: 'player', sellerId: 'seller', sellerName: 'Satıcı',
        price: 1_100_000, source: 'listing', listingPublishedAt: 1_700_000_000_000 - 12 * 60 * 60_000,
        completedAt: 1_700_000_000_000,
      });
      await insertTransactionWithMetrics(ctx, {
        listingGameId: 'market-signal-admin', vehicleGameId: vehicle.gameId,
        buyerType: 'player', buyerId: 'buyer', buyerName: 'Alıcı',
        sellerType: 'system', sellerId: 'system', sellerName: 'Sistem',
        price: 50_000_000, source: 'admin_grant', completedAt: 1_700_000_000_000,
      });
    });
    const rows = await t.run(ctx => ctx.db.query('brandMarketActivityBuckets').collect());
    expect(rows).toHaveLength(2);
    expect(rows.map(row => row.brand)).toEqual(expect.arrayContaining(['Aurin', '__all_brands__']));
    expect(rows[0]).toMatchObject({ weightedSales: 1, weightedPriceRatioTotal: 1.1, weightedListingDurationHours: 12 });
  });

  it('never lets gallery counters go below zero', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'metrics-clamp@example.com' });
      const galleryOwnerId = await ctx.db.insert('players', playerFields(userId, 'metrics_clamp'));
      const listing = { ...listingFields('metrics-clamp-listing', galleryOwnerId), galleryName: 'Metrik Galeri' };
      await adjustGalleryActiveListingStats(ctx, listing, -1);
      await recordGalleryDealOutcome(ctx, galleryOwnerId, 'cancelled');
      const stats = await ctx.db.query('galleryStats').withIndex('by_galleryOwnerId', (q) => q.eq('galleryOwnerId', galleryOwnerId)).unique();
      expect(stats).toMatchObject({ activeListingCount: 0, cancelledDealCount: 1 });
    });
  });

  it('keeps money, vehicle ownership, report and store counters in sync', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'metrics-system@example.com' });
      const playerId = await ctx.db.insert('players', playerFields(userId, 'metrics_system'));
      const player = await ctx.db.get(playerId);
      if (!player) throw new Error('fixture missing');
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance + 250_000 });
      await insertVehicleWithMetrics(ctx, {
        gameId: 'metrics-owned-vehicle', brand: 'Aurin', model: 'A4', trim: 'Premium', year: 2025,
        mileage: 10_000, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1_000_000, lastSalePrice: 1_000_000, rarity: 'standard', ownerType: 'player',
        ownerId: playerId, ownerName: player.displayName, ownershipHistory: [], createdAt: 1_700_000_000_000,
      });
      await recordVehicleOwnerTypeChange(ctx, 'player', 'system');
      await adjustSystemMetrics(ctx, { openReports: 1 });
      await recordStorePurchaseMetrics(ctx, { coinsGranted: 75_000, occurredAt: 1_700_000_000_000 });
      await recordStorePurchaseMetrics(ctx, { refunded: true, occurredAt: 1_700_000_000_000 });
    });

    await t.run(async (ctx) => {
      const system = await readSystemMetrics(ctx);
      const daily = [await readDailyMetrics(ctx, '2023-11-15')];
      expect(system).toMatchObject({ moneySupply: 250_000, totalVehicles: 1, playerOwnedVehicles: 0, openReports: 1 });
      expect(daily[0]).toMatchObject({ storePurchaseCount: 1, storeCoinsGranted: 75_000, storeRefundCount: 1 });
    });
  });

  it('keeps the admin portal owner balance unchanged while exposing unlimited spending power', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'admin-tk-economy@example.com' });
      const playerId = await ctx.db.insert('players', { ...playerFields(userId, 'tahakaraca'), role: 'owner' });
      const player = await ctx.db.get(playerId);
      if (!player) throw new Error('fixture missing');
      expect(availableBalance(player)).toBe(UNLIMITED_MONEY_VALUE);
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance - 900_000 });
      expect((await ctx.db.get(playerId))?.balance).toBe(1_000_000);
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance + 500_000 });
      expect((await ctx.db.get(playerId))?.balance).toBe(1_000_000);
    });
  });

  it('backfills existing totals in resumable scheduled phases', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'metrics-backfill@example.com' });
      const playerId = await ctx.db.insert('players', {
        ...playerFields(userId, 'metrics_backfill'),
        gallery: {
          id: 'backfill-gallery',
          name: 'Backfill Galeri',
          slug: 'backfill-galeri',
          description: 'Test',
          foundedAt: 1_700_000_000_000,
          theme: 'yellow',
        },
      });
      await ctx.db.insert('listings', {
        ...listingFields('metrics-backfill-listing', playerId),
        galleryName: 'Backfill Galeri',
        inspectionShared: true,
      });
      await ctx.db.insert('favorites', {
        playerId,
        listingGameId: 'metrics-backfill-listing',
        vehicleGameId: 'vehicle-metrics-backfill-listing',
        title: 'Backfill aracı',
        priceAtSave: 1_500_000,
        savedAt: 1_700_000_000_000,
      });
      await ctx.db.insert('galleryDeals', {
        vehicleGameId: 'vehicle-metrics-backfill-listing',
        galleryOwnerId: playerId,
        galleryName: 'Backfill Galeri',
        sellerId: playerId,
        sellerName: 'Satıcı',
        mode: 'consignment',
        initiatedBy: 'seller',
        price: 1_500_000,
        commissionRate: 0.05,
        status: 'accepted',
        events: [],
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
      });
      await ctx.db.insert('transactions', {
        listingGameId: 'old-sale',
        vehicleGameId: 'old-vehicle',
        buyerType: 'player',
        buyerId: 'buyer',
        buyerName: 'Alıcı',
        sellerType: 'player',
        sellerId: playerId,
        sellerName: 'Satıcı',
        price: 2_000_000,
        source: 'consignment',
        commission: 100_000,
        galleryId: playerId,
        completedAt: 1_700_000_000_000,
      });
    });

    await t.mutation(runMetricsBackfill, { reset: true });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const state = await ctx.db.query('metricsBackfillState').withIndex('by_key', (q) => q.eq('key', 'v1')).unique();
      const system = await readSystemMetrics(ctx);
      const gallery = await ctx.db.query('galleryStats').collect();
      const listing = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', 'metrics-backfill-listing')).unique();
      expect(state).toMatchObject({ phase: 'done', totalPlayers: 1, totalGalleries: 1, activeListings: 1 });
      expect(system).toMatchObject({ totalPlayers: 1, activeListings: 1, transactionsTotal: 1, totalTradeVolume: 2_000_000 });
      expect(gallery[0]).toMatchObject({ activeListingCount: 1, inspectionSharedActiveListingCount: 1, acceptedDealCount: 1, totalSalesCount: 1 });
      expect(listing?.favoriteCount).toBe(1);
    });
  });
});
