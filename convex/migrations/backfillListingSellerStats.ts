import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalMutation } from '../_generated/server';
import { adjustActiveListingCount } from '../lib/listingSellerStats';

// Eski oyuncu ilanlarını yeni sınırsız aktif-ilan sayacına taşır. Her ilan aynı
// transaction içinde hem sayılır hem işaretlenir; bu nedenle tekrar çalıştırmak
// veya yarıda kalan işi yeniden başlatmak çift sayım oluşturmaz.
const BATCH = 100;
const continueBackfill = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; counted: number; isDone: boolean }
>('migrations/backfillListingSellerStats:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), counted: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    if (!args.cursor) {
      const state = await ctx.db
        .query('listingSellerStatsState')
        .withIndex('by_key', (q) => q.eq('key', 'global'))
        .unique();
      if (state) await ctx.db.patch(state._id, { ready: false, updatedAt: Date.now() });
      else await ctx.db.insert('listingSellerStatsState', { key: 'global', ready: false, updatedAt: Date.now() });
    }
    const page = await ctx.db.query('listings').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let counted = 0;
    for (const listing of page.page) {
      if (listing.sellerType !== 'player' || listing.sellerStatsCounted) continue;
      if (listing.status === 'active') {
        await adjustActiveListingCount(ctx, listing, 1);
        counted += 1;
      }
      await ctx.db.patch(listing._id, { sellerStatsCounted: true });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueBackfill, {
        cursor: page.continueCursor,
      });
    } else {
      const state = await ctx.db
        .query('listingSellerStatsState')
        .withIndex('by_key', (q) => q.eq('key', 'global'))
        .unique();
      if (state) await ctx.db.patch(state._id, { ready: true, updatedAt: Date.now() });
      else await ctx.db.insert('listingSellerStatsState', { key: 'global', ready: true, updatedAt: Date.now() });
    }
    return { scanned: page.page.length, counted, isDone: page.isDone };
  },
});
