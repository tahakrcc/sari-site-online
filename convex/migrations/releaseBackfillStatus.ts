import { v } from 'convex/values';

import { env, query } from '../_generated/server';

// Build öncesi denetim yalnız Node'un yerleşik fetch'iyle bu güvenli özeti
// okuyabilir; hiçbir oyuncu veya satın alma verisi dışarı verilmez.
export const status = query({
  args: {},
  returns: v.object({
    deploymentUrl: v.string(),
    listingSearchReadyAt: v.optional(v.number()),
    vehicleSearchReadyAt: v.optional(v.number()),
    directorySearchReadyAt: v.optional(v.number()),
    gallerySearchReadyAt: v.optional(v.number()),
    directoryCountReadyAt: v.optional(v.number()),
    refundedPromotionsReadyAt: v.optional(v.number()),
    marketBrandAggregationsReadyAt: v.optional(v.number()),
    sellerBrandStatsReadyAt: v.optional(v.number()),
    allReady: v.boolean(),
  }),
  handler: async (ctx) => {
    const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
    const listingSearchReadyAt = metrics?.listingSearchReadyAt;
    const vehicleSearchReadyAt = metrics?.vehicleSearchReadyAt;
    const directorySearchReadyAt = metrics?.directorySearchReadyAt;
    const gallerySearchReadyAt = metrics?.gallerySearchReadyAt;
    const directoryCountReadyAt = metrics?.directoryCountReadyAt;
    const refundedPromotionsReadyAt = metrics?.refundedPromotionsReadyAt;
    const marketBrandAggregationsReadyAt = metrics?.marketBrandAggregationsReadyAt;
    const sellerBrandState = await ctx.db.query('listingSellerBrandStatsState').withIndex('by_key', q => q.eq('key', 'global')).unique();
    const sellerBrandStatsReadyAt = sellerBrandState?.ready ? sellerBrandState.completedAt : undefined;
    return {
      // convex-test bu platform env değişkenini sağlamaz; boş değer build
      // denetiminde beklenen production URL eşleşmesini güvenle geçemez.
      deploymentUrl: env.CONVEX_CLOUD_URL ?? '',
      listingSearchReadyAt,
      vehicleSearchReadyAt,
      directorySearchReadyAt,
      gallerySearchReadyAt,
      directoryCountReadyAt,
      refundedPromotionsReadyAt,
      marketBrandAggregationsReadyAt,
      sellerBrandStatsReadyAt,
      allReady: Boolean(listingSearchReadyAt && vehicleSearchReadyAt && directorySearchReadyAt && gallerySearchReadyAt && directoryCountReadyAt && refundedPromotionsReadyAt && marketBrandAggregationsReadyAt && sellerBrandStatsReadyAt),
    };
  },
});
