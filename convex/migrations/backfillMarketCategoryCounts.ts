import { assertLegacyMetricRebuildAllowed } from '../lib/shardedMetrics';
import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';



// Ana sayfa kategori özet sayaçlarını mevcut marketAggregations satırlarından
// yeniden inşa eder. Baştan (cursor yok) çağrıldığında önce tüm kategori
// sayaçlarını sıfırlar; böylece tekrar çalıştırmak çift sayım yapmaz.
const BATCH = 200;
const continueBackfill = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; isDone: boolean }
>('migrations/backfillMarketCategoryCounts:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    await assertLegacyMetricRebuildAllowed(ctx);
    if (!args.cursor) {
      const existing = await ctx.db.query('marketCategoryCounts').collect();
      for (const row of existing) await ctx.db.delete(row._id);
    }
    const page = await ctx.db.query('marketAggregations').withIndex('by_brand_model').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    for (const row of page.page) {
      const category = row.category ?? 'automobile';
      const existing = await ctx.db.query('marketCategoryCounts').withIndex('by_category', (q) => q.eq('category', category)).first();
      if (existing) await ctx.db.patch(existing._id, { count: existing.count + row.count });
      else await ctx.db.insert('marketCategoryCounts', { category, count: row.count });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueBackfill, { cursor: page.continueCursor });
    }
    return { scanned: page.page.length, isDone: page.isDone };
  },
});
