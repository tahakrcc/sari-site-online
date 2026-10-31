import { internalMutation } from '../functions';
import { v } from 'convex/values';


import { internal } from '../_generated/api';
import { refreshActiveListingGalleryIdentity } from '../lib/galleryDenorm';
import type { Doc, Id } from '../_generated/dataModel';

// Mevcut ilanlara galeri alanlarını (galleryName / galleryPlateText / galleryTier)
// bir defaya mahsus işler. Bu alanlar eklenmeden önce oluşmuş ilanlar aksi hâlde
// galeri markası olmadan görünür.
//
// Çalıştırma:
//   npx convex run migrations/backfillListingGalleryFields:run '{}'
//
// İş idempotenttir: yalnızca değeri farklı olan ilanları yazar, kendini cursor ile
// zincirler ve tekrar çalıştırılabilir.
const BATCH = 200;

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('listings').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    const sellerCache = new Map<string, Doc<'players'> | null>();
    let updated = 0;
    for (const listing of page.page) {
      if (listing.sellerType !== 'player' || listing.status !== 'active') continue;
      const identityId = listing.consignedById ? listing.listedByGalleryId : listing.sellerId;
      if (!identityId) continue;
      let seller = sellerCache.get(identityId);
      if (seller === undefined) {
        seller = await ctx.db.get(identityId as Id<'players'>).catch(() => null);
        sellerCache.set(identityId, seller ?? null);
      }
      if (await refreshActiveListingGalleryIdentity(ctx, listing, seller ?? null)) updated += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillListingGalleryFields.run, {
        cursor: page.continueCursor,
      });
    }
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
