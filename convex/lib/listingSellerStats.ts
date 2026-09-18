import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { adjustGalleryActiveListingStats } from './metrics';

type ListingQuotaFields = Pick<
  Doc<'listings'>,
  'sellerType' | 'sellerId' | 'listedByGalleryId' | 'hideGallery' | 'galleryName' | 'consignedById'
>;

export type ListingSellerCounts = {
  activePersonalCount: number;
  activeGalleryCount: number;
  activeConsignmentCount: number;
};

export function listingUsesGalleryQuota(listing: ListingQuotaFields, sellerId: Id<'players'>): boolean {
  return listing.listedByGalleryId === sellerId
    || (listing.sellerId === sellerId && !listing.hideGallery && Boolean(listing.galleryName));
}

export async function listingSellerCounts(
  ctx: QueryCtx | MutationCtx,
  sellerId: Id<'players'>,
): Promise<ListingSellerCounts | null> {
  const state = await ctx.db
    .query('listingSellerStatsState')
    .withIndex('by_key', (q) => q.eq('key', 'global'))
    .unique();
  if (!state?.ready) return null;
  const row = await ctx.db
    .query('listingSellerStats')
    .withIndex('by_seller', (q) => q.eq('sellerId', sellerId))
    .unique();
  if (!row) return null;
  return {
    activePersonalCount: row.activePersonalCount,
    activeGalleryCount: row.activeGalleryCount,
    activeConsignmentCount: row.activeConsignmentCount,
  };
}

export async function adjustActiveListingCount(
  ctx: MutationCtx,
  listing: ListingQuotaFields,
  delta: 1 | -1,
): Promise<void> {
  if (listing.sellerType !== 'player') return;
  await adjustGalleryActiveListingStats(ctx, listing, delta);
  const sellerId = listing.sellerId as Id<'players'>;
  const existing = await ctx.db
    .query('listingSellerStats')
    .withIndex('by_seller', (q) => q.eq('sellerId', sellerId))
    .unique();
  const current: ListingSellerCounts = existing ?? {
    activePersonalCount: 0,
    activeGalleryCount: 0,
    activeConsignmentCount: 0,
  };
  const gallery = listingUsesGalleryQuota(listing, sellerId);
  const next = {
    activePersonalCount: Math.max(0, current.activePersonalCount + (gallery ? 0 : delta)),
    activeGalleryCount: Math.max(0, current.activeGalleryCount + (gallery ? delta : 0)),
    activeConsignmentCount: Math.max(0, current.activeConsignmentCount + (listing.consignedById ? delta : 0)),
    updatedAt: Date.now(),
  };
  if (existing) await ctx.db.patch(existing._id, next);
  else await ctx.db.insert('listingSellerStats', { sellerId, ...next });
}
