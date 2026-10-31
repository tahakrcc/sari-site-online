/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';
import { zeroSystemMetrics } from './lib/shardedMetrics';
import { setListingStatus } from './lib/aggregations';

const modules = import.meta.glob('./**/*.ts');

function listing(gameId: string, sellerType: 'player' | 'system', status: 'active' | 'closed') {
  return {
    gameId, vehicleGameId: `vehicle-${gameId}`, brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
    mileage: 10_000, price: 1_000_000, location: 'Adana', sellerType,
    sellerId: sellerType === 'system' ? 'system-market' : 'player-1', sellerName: 'Satıcı', sellerRating: 5,
    status, fuel: 'Benzin', transmission: 'Otomatik', color: 'blue',
    category: 'automobile', postedAtLabel: 'Şimdi', publishedAt: 1,
  };
}

describe('active listing metric reconciliation', () => {
  it('reports drift, repairs both totals atomically, and is idempotent', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async ctx => {
      await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), activeListings: 7, systemListings: 6 });
      await ctx.db.insert('marketAggregations', { brand: 'Auron', model: 'A5', category: 'automobile', count: 7 });
      const system = await ctx.db.insert('listings', listing('system', 'system', 'active'));
      await ctx.db.insert('listings', listing('player', 'player', 'active'));
      await ctx.db.insert('listings', listing('closed', 'system', 'closed'));
      return { system };
    });
    const preview = await t.mutation(internal.migrations.reconcileActiveListingMetrics.run, { dryRun: true });
    expect(preview).toMatchObject({ actualActive: 2, actualSystem: 1, recordedActive: 7, recordedSystem: 6, activeDelta: -5, systemDelta: -5, categoryDeltas: [{ category: 'automobile', delta: 2 }], aggregationChanges: 1, applied: false });
    expect(await t.query(api.listings.activeCount, {})).toBe(7);

    await t.mutation(internal.migrations.reconcileActiveListingMetrics.run, { dryRun: false });
    expect(await t.query(api.listings.activeCount, {})).toBe(2);
    expect((await t.query(api.listings.marketCategorySummary, {})).categories.find((row) => row.category === 'automobile')?.count).toBe(2);
    expect((await t.run(ctx => ctx.db.query('marketAggregations').take(10)))[0]?.count).toBe(2);
    expect(await t.mutation(internal.migrations.reconcileActiveListingMetrics.run, { dryRun: false }))
      .toMatchObject({ actualActive: 2, actualSystem: 1, activeDelta: 0, systemDelta: 0, categoryDeltas: [], aggregationChanges: 0 });

    await t.run(ctx => setListingStatus(ctx, ids.system, 'closed'));
    expect(await t.query(api.listings.activeCount, {})).toBe(1);
  });

  it('counts the same brand and model separately by category after reconciliation', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), activeListings: 2 });
      await ctx.db.insert('marketAggregations', { brand: 'Auron', model: 'A5', category: 'automobile', count: 2 });
      await ctx.db.insert('listings', listing('car', 'player', 'active'));
      await ctx.db.insert('listings', { ...listing('bike', 'player', 'active'), category: 'motorcycle' });
    });
    expect(await t.query(api.listings.activeFilteredCount, { brands: ['Auron'], category: 'motorcycle' })).toBeNull();
    await t.mutation(internal.migrations.reconcileActiveListingMetrics.run, { dryRun: false });
    expect(await t.query(api.listings.activeFilteredCount, { brands: ['Auron'], category: 'automobile' })).toBe(1);
    expect(await t.query(api.listings.activeFilteredCount, { brands: ['Auron'], category: 'motorcycle' })).toBe(1);
    expect(await t.query(api.listings.activeFilteredCount, { brands: ['Auron'] })).toBe(2);
  });
});
