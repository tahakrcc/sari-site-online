import { v } from 'convex/values';
import { internalMutation } from '../functions';
import { addMetricDeltas, readMarketCategories, readSystemMetric } from '../lib/shardedMetrics';
import { adjustSystemMetrics } from '../lib/metrics';

// One-off repair for the historical listing counter drift. The count and its
// correction share a transaction, so listings created or closed concurrently
// cannot land between the scan and the counter adjustment. Refuse to run once
// the active set exceeds the bounded repair size; use a staged migration then.
const MAX_ACTIVE_LISTINGS = 2_500;

export const run = internalMutation({
  args: { dryRun: v.boolean() },
  returns: v.object({
    actualActive: v.number(),
    actualSystem: v.number(),
    recordedActive: v.number(),
    recordedSystem: v.number(),
    activeDelta: v.number(),
    systemDelta: v.number(),
    categoryDeltas: v.array(v.object({ category: v.string(), delta: v.number() })),
    aggregationChanges: v.number(),
    applied: v.boolean(),
  }),
  handler: async (ctx, { dryRun }) => {
    const rows = await ctx.db.query('listings')
      .withIndex('by_status_and_publishedAt', (q) => q.eq('status', 'active'))
      .take(MAX_ACTIVE_LISTINGS + 1);
    if (rows.length > MAX_ACTIVE_LISTINGS) {
      throw new Error(`Aktif ilan sayısı ${MAX_ACTIVE_LISTINGS} sınırını aşıyor; parçalı uzlaştırma gerekli.`);
    }
    const actualActive = rows.length;
    const actualSystem = rows.filter((row) => row.sellerType === 'system').length;
    const recordedActive = await readSystemMetric(ctx, 'activeListings');
    const recordedSystem = await readSystemMetric(ctx, 'systemListings');
    const activeDelta = actualActive - recordedActive;
    const systemDelta = actualSystem - recordedSystem;
    const actualCategories = new Map<string, number>();
    const actualModels = new Map<string, { brand: string; model: string; category: string; count: number; categoryCounts: Record<string, number>; categoryCountsReady: boolean }>();
    for (const row of rows) {
      const category = row.category ?? 'automobile';
      actualCategories.set(category, (actualCategories.get(category) ?? 0) + 1);
      if (row.brand && row.model) {
        const key = `${row.brand}\u0000${row.model}`;
        const previous = actualModels.get(key);
        actualModels.set(key, {
          brand: row.brand, model: row.model, category: previous?.category ?? category,
          count: (previous?.count ?? 0) + 1,
          categoryCounts: { ...previous?.categoryCounts, [category]: (previous?.categoryCounts[category] ?? 0) + 1 },
          categoryCountsReady: true,
        });
      }
    }
    const categoryBaselines = await ctx.db.query('marketCategoryCounts').withIndex('by_category').take(65);
    if (categoryBaselines.length === 65) throw new Error('Kategori özeti 64 satırı aşıyor; elle inceleme gerekli.');
    const recordedCategories = new Map((await readMarketCategories(ctx)).map((row) => [row.category, row.count]));
    const categoryDeltas = [...new Set([...actualCategories.keys(), ...recordedCategories.keys()])]
      .map((category) => ({ category, delta: (actualCategories.get(category) ?? 0) - (recordedCategories.get(category) ?? 0) }))
      .filter(({ delta }) => delta !== 0);
    const aggregations = await ctx.db.query('marketAggregations').withIndex('by_brand_model').take(501);
    if (aggregations.length === 501) throw new Error('Marka/model özeti 500 satırı aşıyor; elle inceleme gerekli.');
    const seenModels = new Set<string>();
    let aggregationChanges = 0;
    for (const existing of aggregations) {
      const key = `${existing.brand}\u0000${existing.model}`;
      const expected = actualModels.get(key);
      if (!expected || seenModels.has(key)) {
        aggregationChanges++;
        if (!dryRun) await ctx.db.delete(existing._id);
      } else if (existing.count !== expected.count || existing.category !== expected.category
        || !existing.categoryCountsReady
        || Object.keys(expected.categoryCounts).some(category => existing.categoryCounts?.[category] !== expected.categoryCounts[category])
        || Object.keys(existing.categoryCounts ?? {}).some(category => expected.categoryCounts[category] === undefined)) {
        aggregationChanges++;
        if (!dryRun) await ctx.db.patch(existing._id, expected);
      }
      seenModels.add(key);
    }
    for (const [key, expected] of actualModels) {
      if (seenModels.has(key)) continue;
      aggregationChanges++;
      if (!dryRun) await ctx.db.insert('marketAggregations', expected);
    }
    if (!dryRun && (activeDelta || systemDelta)) {
      await adjustSystemMetrics(ctx, { activeListings: activeDelta, systemListings: systemDelta });
    }
    if (!dryRun && categoryDeltas.length) {
      const known = new Set(categoryBaselines.map((row) => row.category));
      for (const { category } of categoryDeltas) {
        if (!known.has(category)) await ctx.db.insert('marketCategoryCounts', { category, count: 0 });
      }
      await addMetricDeltas(ctx, 'category', Object.fromEntries(categoryDeltas.map(({ category, delta }) => [category, delta])));
    }
    return { actualActive, actualSystem, recordedActive, recordedSystem, activeDelta, systemDelta, categoryDeltas, aggregationChanges, applied: !dryRun };
  },
});
