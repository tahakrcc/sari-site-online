import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalMutation } from '../_generated/server';

// İşlem belgelerine galeri panosunun ihtiyaç duyduğu denormalize alanları taşır:
// vehicleBrand (uzmanlık/marka sayımı) ve listingPublishedAt (ortalama satış süresi).
// Yalnız eksik alanları doldurur; tekrar çalıştırmak veya yarıda kalan işi yeniden
// başlatmak zaten dolu satırları atlar (idempotent).
const BATCH = 100;
const continueBackfill = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; patched: number; isDone: boolean }
>('migrations/backfillTransactionDenorm:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), patched: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('transactions').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let patched = 0;
    for (const transaction of page.page) {
      const needsBrand = transaction.vehicleBrand === undefined;
      // Yalnız gerçek bir ilana bağlı satışlarda yayın zamanı aranır.
      const needsPublishedAt = transaction.listingPublishedAt === undefined
        && (transaction.source === 'listing' || transaction.source === 'consignment');
      if (!needsBrand && !needsPublishedAt) continue;

      const patch: { vehicleBrand?: string; listingPublishedAt?: number } = {};
      if (needsBrand) {
        const vehicle = await ctx.db.query('vehicles')
          .withIndex('by_gameId', (q) => q.eq('gameId', transaction.vehicleGameId))
          .unique();
        if (vehicle) patch.vehicleBrand = vehicle.brand;
      }
      if (needsPublishedAt) {
        const listing = await ctx.db.query('listings')
          .withIndex('by_gameId', (q) => q.eq('gameId', transaction.listingGameId))
          .unique();
        if (listing) patch.listingPublishedAt = listing.publishedAt;
      }
      if (patch.vehicleBrand !== undefined || patch.listingPublishedAt !== undefined) {
        await ctx.db.patch(transaction._id, patch);
        patched += 1;
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueBackfill, { cursor: page.continueCursor });
    }
    return { scanned: page.page.length, patched, isDone: page.isDone };
  },
});
