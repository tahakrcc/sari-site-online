import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { internal } from '../_generated/api';
import { adjustSellerBrandStats } from '../lib/listingSellerBrands';

const BATCH_SIZE = 50;

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), counted: v.number(), isDone: v.boolean(), continueCursor: v.optional(v.string()) }),
  handler: async (ctx, args) => {
    if (!args.cursor) {
      const state = await ctx.db.query('listingSellerBrandStatsState')
        .withIndex('by_key', q => q.eq('key', 'global')).unique();
      if (state) await ctx.db.patch(state._id, { ready: false, completedAt: undefined });
      else await ctx.db.insert('listingSellerBrandStatsState', { key: 'global', ready: false });
    }
    const page = await ctx.db.query('listings').paginate({ cursor: args.cursor ?? null, numItems: BATCH_SIZE });
    let counted = 0;
    for (const listing of page.page) {
      if (listing.sellerType !== 'player' || listing.status !== 'active' || listing.sellerBrandStatsCounted) continue;
      await adjustSellerBrandStats(ctx, listing, 1);
      await ctx.db.patch(listing._id, { sellerBrandStatsCounted: true });
      counted += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillListingSellerBrandStats.run, { cursor: page.continueCursor });
    } else {
      const state = await ctx.db.query('listingSellerBrandStatsState')
        .withIndex('by_key', q => q.eq('key', 'global')).unique();
      if (state) await ctx.db.patch(state._id, { ready: true, completedAt: Date.now() });
    }
    return { scanned: page.page.length, counted, isDone: page.isDone, continueCursor: page.isDone ? undefined : page.continueCursor };
  },
});
