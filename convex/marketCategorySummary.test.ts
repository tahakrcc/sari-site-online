/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { setListingStatus } from './lib/aggregations';

const modules = import.meta.glob('./**/*.ts');

function listingDoc(gameId: string, category: string, status: 'active' | 'closed') {
  return {
    gameId, vehicleGameId: `veh-${gameId}`, brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
    mileage: 10_000, price: 1_000_000, location: 'İstanbul', sellerType: 'system' as const,
    sellerId: 'system-market', sellerName: 'Sistem', sellerRating: 5, status, fuel: 'Benzin',
    transmission: 'Otomatik', color: 'blue', category, postedAtLabel: 'Şimdi', publishedAt: Date.now(),
  };
}

describe('ana sayfa kategori özeti sayacı', () => {
  test('ilan aktifleşince kategori sayacı artar, kapanınca azalır', async () => {
    const t = convexTest(schema, modules);

    const ids = await t.run(async (ctx) => {
      const a = await ctx.db.insert('listings', listingDoc('C-1', 'automobile', 'closed'));
      const b = await ctx.db.insert('listings', listingDoc('C-2', 'automobile', 'closed'));
      const m = await ctx.db.insert('listings', listingDoc('M-1', 'motorcycle', 'closed'));
      return { a, b, m } as Record<string, Id<'listings'>>;
    });

    // Üç ilanı aktifleştir → automobile:2, motorcycle:1
    await t.run(async (ctx) => {
      await setListingStatus(ctx, ids.a, 'active');
      await setListingStatus(ctx, ids.b, 'active');
      await setListingStatus(ctx, ids.m, 'active');
    });

    let summary = await t.query(api.listings.marketCategorySummary, {});
    expect(summary.total).toBe(3);
    expect(await t.query(api.listings.activeCount, {})).toBe(3);
    expect(summary.categories.find((c) => c.category === 'automobile')?.count).toBe(2);
    expect(summary.categories.find((c) => c.category === 'motorcycle')?.count).toBe(1);

    // Bir automobile ilanını kapat → automobile:1
    await t.run(async (ctx) => { await setListingStatus(ctx, ids.a, 'closed'); });
    summary = await t.query(api.listings.marketCategorySummary, {});
    expect(summary.total).toBe(2);
    expect(summary.categories.find((c) => c.category === 'automobile')?.count).toBe(1);

    // Son motosikleti de kapat → motorcycle sayacı silinir (0'a düşünce)
    await t.run(async (ctx) => { await setListingStatus(ctx, ids.m, 'closed'); });
    summary = await t.query(api.listings.marketCategorySummary, {});
    expect(summary.categories.find((c) => c.category === 'motorcycle')).toBeUndefined();
    expect(summary.total).toBe(1);
    expect(await t.query(api.listings.activeCount, {})).toBe(1);
  });

  test('listing count uses the global metric when legacy category totals lag behind', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      await ctx.db.insert('marketCategoryCounts', { category: 'automobile', count: 100 });
      await ctx.db.insert('systemMetrics', { key: 'global', activeListings: 6013,
        totalPlayers: 0, totalAdmins: 0, totalGalleries: 0, totalVehicles: 0,
        playerOwnedVehicles: 0, systemListings: 0, openReports: 0,
        moneySupply: 0, transactionsTotal: 0, totalTradeVolume: 0, updatedAt: 0 });
    });
    expect(await t.query(api.listings.activeCount, {})).toBe(6013);
  });

  test('backfill kategori sayaçlarını marketAggregations\'tan yeniden kurar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('marketAggregations', { brand: 'Auron', model: 'A5', count: 4, category: 'automobile' });
      await ctx.db.insert('marketAggregations', { brand: 'Auron', model: 'A7', count: 2, category: 'automobile' });
      await ctx.db.insert('marketAggregations', { brand: 'Moto', model: 'X', count: 3, category: 'motorcycle' });
      // Kategorisi olmayan eski satır → 'automobile' kabul edilir.
      await ctx.db.insert('marketAggregations', { brand: 'Eski', model: 'Y', count: 1 });
    });
    await t.mutation((await import('./_generated/api')).internal.migrations.backfillMarketCategoryCounts.run, {});
    const summary = await t.query(api.listings.marketCategorySummary, {});
    expect(summary.categories.find((c) => c.category === 'automobile')?.count).toBe(7);
    expect(summary.categories.find((c) => c.category === 'motorcycle')?.count).toBe(3);
    expect(summary.total).toBe(10);
  });
});
