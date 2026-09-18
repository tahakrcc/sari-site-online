import { v } from 'convex/values';

import { internalMutation } from '../_generated/server';
import { internal } from '../_generated/api';
import { galleryListingFields } from '../lib/galleryDenorm';
import type { Doc, Id } from '../_generated/dataModel';
import { adjustActiveListingCount, listingUsesGalleryQuota } from '../lib/listingSellerStats';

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
      if (listing.sellerType !== 'player') continue;
      let seller = sellerCache.get(listing.sellerId);
      if (seller === undefined) {
        seller = await ctx.db.get(listing.sellerId as Id<'players'>).catch(() => null);
        sellerCache.set(listing.sellerId, seller ?? null);
      }
      const fields = galleryListingFields(seller);
      if (
        listing.galleryName === fields.galleryName
        && listing.galleryPlateText === fields.galleryPlateText
        && listing.galleryTier === fields.galleryTier
      ) continue;
      const statsSellerId = listing.sellerId as Id<'players'>;
      const wasGalleryQuota = listingUsesGalleryQuota(listing, statsSellerId);
      const nextListing = { ...listing, ...fields };
      const willUseGalleryQuota = listingUsesGalleryQuota(nextListing, statsSellerId);
      if (listing.status === 'active' && listing.sellerStatsCounted && wasGalleryQuota !== willUseGalleryQuota) {
        await adjustActiveListingCount(ctx, listing, -1);
        await adjustActiveListingCount(ctx, nextListing, 1);
      }
      await ctx.db.patch(listing._id, {
        galleryName: fields.galleryName,
        galleryPlateText: fields.galleryPlateText,
        galleryTier: fields.galleryTier,
      });
      updated += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillListingGalleryFields.run, {
        cursor: page.continueCursor,
      });
    }
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
