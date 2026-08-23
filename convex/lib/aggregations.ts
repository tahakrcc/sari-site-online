import { MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { internal } from '../_generated/api';

export async function incrementMarketCount(ctx: MutationCtx, brand: string, model: string, delta: number) {
  if (!brand || !model || delta === 0) return;
  const existing = await ctx.db.query('marketAggregations').withIndex('by_brand_model', q => q.eq('brand', brand).eq('model', model)).unique();
  if (existing) {
    const newCount = existing.count + delta;
    if (newCount <= 0) {
      await ctx.db.delete(existing._id);
    } else {
      await ctx.db.patch(existing._id, { count: newCount });
    }
  } else if (delta > 0) {
    await ctx.db.insert('marketAggregations', { brand, model, count: delta });
  }
}

export async function setListingStatus(ctx: MutationCtx, listingId: Id<"listings">, newStatus: Doc<'listings'>['status']): Promise<void> {
  const listing = await ctx.db.get(listingId);
  if (!listing) return;
  
  if (listing.status === 'active' && newStatus !== 'active') {
    await incrementMarketCount(ctx, listing.brand, listing.model, -1);
  } else if (listing.status !== 'active' && newStatus === 'active') {
    await incrementMarketCount(ctx, listing.brand, listing.model, 1);
  }
  
  await ctx.db.patch(listingId, { status: newStatus });
  if (listing.status === 'active' && newStatus !== 'active' && listing.sellerType === 'system' && listing.sellerId === 'system-market') {
    await ctx.scheduler.runAfter(1_000, internal.systemReplenishment.trigger, { reason: 'listing_closed' });
  }
}
