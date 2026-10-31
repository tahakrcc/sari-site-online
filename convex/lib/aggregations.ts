import { addMetricDeltas } from './shardedMetrics';
import { MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { internal } from '../_generated/api';
import { adjustActiveListingCount } from './listingSellerStats';
import { adjustSellerBrandStats } from './listingSellerBrands';
import { adjustSystemMetrics } from './metrics';
import { enqueueListingClosedFanout } from './notificationFanout';
import { setVehicleListingAvailability } from './vehicleAvailability';

async function adjustMarketBrandCount(ctx: MutationCtx, brand: string, delta: number) {
  if (delta === 0) return;
  const total = await ctx.db.query('marketBrandAggregations').withIndex('by_brand', q => q.eq('brand', brand)).unique();
  if (total) {
    const next = total.count + delta;
    if (next <= 0) await ctx.db.delete(total._id);
    else await ctx.db.patch(total._id, { count: next, updatedAt: Date.now() });
  } else if (delta > 0) {
    await ctx.db.insert('marketBrandAggregations', { brand, count: delta, updatedAt: Date.now() });
  }
}

export async function incrementMarketCount(
  ctx: MutationCtx,
  brand: string,
  model: string,
  delta: number,
  category?: string,
  sellerType?: Doc<'listings'>['sellerType'],
) {
  if (!brand || !model || delta === 0) return;
  await adjustSystemMetrics(ctx, {
    activeListings: delta,
    systemListings: sellerType === 'system' ? delta : 0,
  });
  await adjustMarketCategoryCount(ctx, category ?? 'automobile', delta);
  const existing = await ctx.db.query('marketAggregations').withIndex('by_brand_model', q => q.eq('brand', brand).eq('model', model)).first();
  if (existing) {
    if (existing.brandAggregateReady) await adjustMarketBrandCount(ctx, brand, delta);
    const newCount = existing.count + delta;
    if (newCount <= 0) {
      await ctx.db.delete(existing._id);
    } else {
      const normalizedCategory = category ?? 'automobile';
      const categoryCounts = existing.categoryCountsReady
        ? { ...existing.categoryCounts, [normalizedCategory]: (existing.categoryCounts?.[normalizedCategory] ?? 0) + delta }
        : undefined;
      if (categoryCounts && categoryCounts[normalizedCategory] <= 0) delete categoryCounts[normalizedCategory];
      await ctx.db.patch(existing._id, {
        count: newCount,
        ...(existing.category ? {} : { category: normalizedCategory }),
        ...(categoryCounts ? { categoryCounts } : {}),
      });
    }
  } else if (delta > 0) {
    const normalizedCategory = category ?? 'automobile';
    await adjustMarketBrandCount(ctx, brand, delta);
    await ctx.db.insert('marketAggregations', { brand, model, count: delta, category: normalizedCategory, categoryCounts: { [normalizedCategory]: delta }, categoryCountsReady: true, brandAggregateReady: true });
  }
}

// Kategori başına aktif ilan sayacı (ana sayfa özeti). marketAggregations ile
// aynı çağrıda güncellenir; sıfır kategoriler okuma sırasında elenir.
async function adjustMarketCategoryCount(ctx: MutationCtx, category: string, delta: number) {
  const existing = await ctx.db.query('marketCategoryCounts').withIndex('by_category', q => q.eq('category', category)).unique();
  // Retain the pre-sharding baseline; a zero row also registers a new category.
  if (!existing) await ctx.db.insert('marketCategoryCounts', { category, count: 0 });
  await addMetricDeltas(ctx, 'category', { [category]: delta });
}

export async function setListingStatus(ctx: MutationCtx, listingId: Id<"listings">, newStatus: Doc<'listings'>['status']): Promise<void> {
  const listing = await ctx.db.get(listingId);
  if (!listing) return;
  
  if (listing.status === 'active' && newStatus !== 'active') {
    await incrementMarketCount(ctx, listing.brand, listing.model, -1, listing.category, listing.sellerType);
    if (listing.sellerStatsCounted) await adjustActiveListingCount(ctx, listing, -1);
    if (listing.sellerBrandStatsCounted) await adjustSellerBrandStats(ctx, listing, -1);
  } else if (listing.status !== 'active' && newStatus === 'active') {
    await incrementMarketCount(ctx, listing.brand, listing.model, 1, listing.category, listing.sellerType);
    await adjustActiveListingCount(ctx, listing, 1);
    await adjustSellerBrandStats(ctx, listing, 1);
  }
  
  await ctx.db.patch(listingId, {
    status: newStatus,
    ...(listing.sellerType === 'player' ? { sellerStatsCounted: true } : {}),
    ...(listing.sellerType === 'player' && listing.status !== newStatus
      ? { sellerBrandStatsCounted: newStatus === 'active' } : {}),
  });
  await setVehicleListingAvailability(ctx, listing.vehicleGameId, newStatus === 'active' ? listing.gameId : undefined);

  // İlan artık aktif değilse favorileyenleri bilgilendir. Favoriyi koruyoruz;
  // Favorilerim ekranı işlemi SATILDI veya KALDIRILDI olarak göstermeye devam eder.
  if (listing.status === 'active' && newStatus !== 'active') {
    await enqueueListingClosedFanout(ctx, {
      listingGameId: listing.gameId,
      vehicleGameId: listing.vehicleGameId,
    });
  }

  if (listing.status === 'active' && newStatus !== 'active' && listing.sellerType === 'system' && listing.sellerId === 'system-market' && listing.kind !== 'emergency') {
    await ctx.scheduler.runAfter(1_000, internal.systemReplenishment.trigger, { reason: 'listing_closed' });
  }
}
