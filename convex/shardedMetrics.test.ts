import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import { modules } from './test.setup';
import { addMetricDeltas, readDailyMetrics, readSystemMetrics, readMarketCategories, zeroSystemMetrics } from './lib/shardedMetrics';
import { getSystemStats, updateSystemStats } from './lib/systemStats';

describe('sharded metric migration and atomicity', () => {
  test('adds signed deltas to unchanged legacy totals across all reader paths', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), moneySupply: 1000, activeListings: 10, backfilledAt: 1 });
      await ctx.db.insert('systemStats', { type: 'singleton', totalListingFees: 500, totalScrapIncome: 20, totalScrapExpenses: 30 });
      await ctx.db.insert('marketCategoryCounts', { category: 'automobile', count: 10 });
      await ctx.db.insert('dailyMetrics', { dayKey: '2026-10-10', transactionCount: 10, transactionVolume: 100, galleryCommission: 0, storePurchaseCount: 0, storeCoinsGranted: 0, storeRefundCount: 0, newPlayerCount: 0, updatedAt: 1 });
    });
    await Promise.all(Array.from({ length: 20 }, (_, i) => t.run(async ctx => {
      await addMetricDeltas(ctx, 'global', { moneySupply: i % 2 ? -10 : 15, activeListings: i % 2 ? -1 : 1 });
      await addMetricDeltas(ctx, 'day:2026-10-10', { transactionCount: 1, transactionVolume: 5 });
      await addMetricDeltas(ctx, 'category', { automobile: i % 2 ? -1 : 1 });
      await updateSystemStats(ctx, { listingFee: 2 });
    })));
    await t.run(async ctx => {
      expect(await readSystemMetrics(ctx)).toMatchObject({ moneySupply: 1050, activeListings: 10, backfilledAt: 1 });
      expect(await readDailyMetrics(ctx, '2026-10-10')).toMatchObject({ transactionCount: 30, transactionVolume: 200 });
      expect(await getSystemStats(ctx)).toMatchObject({ totalListingFees: 540, totalScrapIncome: 20, totalScrapExpenses: 30 });
      expect(await readMarketCategories(ctx)).toEqual([{ category: 'automobile', count: 10 }]);
      expect(await ctx.db.query('systemMetrics').unique()).toMatchObject({ moneySupply: 1000, activeListings: 10 });
      expect(await ctx.db.query('marketCategoryCounts').unique()).toMatchObject({ count: 10 });
      expect(await ctx.db.query('dailyMetrics').unique()).toMatchObject({ transactionCount: 10 });
    });
  });

  test('component writes roll back with a failed business transaction', async () => {
    const t = convexTest(schema, modules);
    await expect(t.run(async ctx => {
      await addMetricDeltas(ctx, 'global', { moneySupply: 100 });
      await updateSystemStats(ctx, { listingFee: 50 });
      throw new Error('business failure');
    })).rejects.toThrow('business failure');
    await t.run(async ctx => {
      expect((await readSystemMetrics(ctx)).moneySupply).toBe(0);
      expect((await getSystemStats(ctx)).totalListingFees).toBe(0);
      expect(await ctx.db.query('systemMetrics').unique()).toBeNull();
    });
  });

  test('parallel additions inside one transaction are atomic', async () => {
    const t = convexTest(schema, modules);
    // Initialize immutable metadata before checking concurrent component writes.
    await t.run(ctx => addMetricDeltas(ctx, 'global', { transactionsTotal: 1 }));
    await t.run(async ctx => { await Promise.all(Array.from({ length: 50 }, () => addMetricDeltas(ctx, 'global', { transactionsTotal: 1 }))); });
    expect((await t.run(readSystemMetrics)).transactionsTotal).toBe(51);
  });

  test('parallel first use creates exactly one baseline', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => { await Promise.all(Array.from({ length: 10 }, () => addMetricDeltas(ctx, 'global', { moneySupply: 1 }))); });
    expect((await t.run(readSystemMetrics)).moneySupply).toBe(10);
    expect(await t.run(ctx => ctx.db.query('systemMetrics').collect())).toHaveLength(1);
  });

  test('legacy rebuilds cannot overwrite a live sharded baseline', async () => {
    const t = convexTest(schema, modules);
    await t.run(ctx => addMetricDeltas(ctx, 'global', { moneySupply: 100 }));
    await expect(t.mutation(makeFunctionReference<'mutation', { reset?: boolean }>('migrations/backfillOperationalMetrics:run'), { reset: true })).rejects.toThrow('çift sayıma');
    await expect(t.mutation(makeFunctionReference<'mutation', Record<string, never>>('migrations/backfillMarketCategoryCounts:run'), {})).rejects.toThrow('çift sayıma');
    expect((await t.run(readSystemMetrics)).moneySupply).toBe(100);
  });
});
