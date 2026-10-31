import { convexTest } from 'convex-test';
import { expect, test, vi } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';
import { readGlobalMarketActivity, recordBrandMarketSale } from './lib/brandMarketActivity';

test('global activity keeps the old hourly baseline and writes independent shards', async () => {
  const t = convexTest(schema, modules);
  const now = 3600000 * 100;
  await t.run(ctx => ctx.db.insert('brandMarketActivityBuckets', {
    brand: '__all_brands__', bucketAt: now, weightedSales: 10, grossSales: 1000,
    priceRatioWeight: 10, weightedPriceRatioTotal: 10, listingDurationWeight: 10, weightedListingDurationHours: 10,
  }));
  const random = vi.spyOn(Math, 'random');
  try {
    for (const value of [0, 0.99]) {
      random.mockReturnValue(value);
      await t.run(ctx => recordBrandMarketSale(ctx, {
        source: 'listing', buyerType: 'player', sellerType: 'player', price: 100, referenceMarketValue: 100,
        completedAt: now, listingPublishedAt: now - 3600000, vehicleBrand: 'Aurin',
      }));
    }
  } finally { random.mockRestore(); }
  await t.run(async ctx => {
    const rows = await ctx.db.query('brandMarketActivityBuckets').withIndex('by_brand_bucketAt', q => q.eq('brand', '__all_brands__')).collect();
    expect(rows.map(row => row.shard).sort()).toEqual([0, 31, undefined]);
    expect(rows.find(row => row.shard === undefined)?.weightedSales).toBe(10);
    expect(await readGlobalMarketActivity(ctx, now)).toMatchObject([{ weightedSales: 12, grossSales: 1200, weightedPriceRatioTotal: 12 }]);
    expect(await readGlobalMarketActivity(ctx, now + 8 * 24 * 3600000)).toEqual([]);
  });
});
