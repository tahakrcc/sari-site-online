import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

type BrandListing = Pick<Doc<'listings'>, 'sellerType' | 'sellerId' | 'brand' | 'rarity' | 'consignedById'>;

export function isRareListing(listing: BrandListing) {
  return listing.rarity !== undefined && listing.rarity !== 'standard';
}

export async function adjustSellerBrandStats(ctx: MutationCtx, listing: BrandListing, delta: 1 | -1) {
  if (listing.sellerType !== 'player') return;
  const existing = await ctx.db.query('listingSellerBrandStats')
    .withIndex('by_seller_brand', q => q.eq('sellerId', listing.sellerId).eq('brand', listing.brand))
    .unique();
  const activeCount = Math.max(0, (existing?.activeCount ?? 0) + delta);
  const rareCount = Math.max(0, (existing?.rareCount ?? 0) + (isRareListing(listing) ? delta : 0));
  const consignmentCount = Math.max(0, (existing?.consignmentCount ?? 0) + (listing.consignedById ? delta : 0));
  if (existing) {
    if (activeCount === 0) await ctx.db.delete(existing._id);
    else await ctx.db.patch(existing._id, { activeCount, rareCount, consignmentCount });
  } else if (delta > 0) {
    await ctx.db.insert('listingSellerBrandStats', { sellerId: listing.sellerId, brand: listing.brand, activeCount, rareCount, consignmentCount });
  }
}

export async function sellerBrandStatsReady(ctx: QueryCtx) {
  const state = await ctx.db.query('listingSellerBrandStatsState')
    .withIndex('by_key', q => q.eq('key', 'global')).unique();
  return state?.ready === true;
}
