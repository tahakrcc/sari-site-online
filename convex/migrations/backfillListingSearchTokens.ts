import { internalMutation } from '../functions';
import { v } from 'convex/values';

import { internal } from '../_generated/api';

import { buildListingSearchTokens } from '../../shared/search';
import { setReleaseBackfillReady } from '../lib/metrics';

const BATCH = 200;

// Eski ilanların da yeni akıllı arama alanlarından ve Türkçe karakter
// normalizasyonundan yararlanması için idempotent, sayfalı arama indeksi yenilemesi.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) await setReleaseBackfillReady(ctx, 'listingSearchReadyAt', false);
    const page = await ctx.db.query('listings').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    let updated = 0;
    for (const listing of page.page) {
      const searchTokens = buildListingSearchTokens([
        listing.gameId, listing.vehicleGameId, listing.title, listing.brand, listing.model,
        listing.trim, listing.year, listing.mileage, listing.fuel, listing.transmission,
        listing.color, listing.categoryLabel, listing.bodyType, listing.location,
        listing.sellerName, listing.galleryName, listing.specialName, listing.serialNumber,
      ]);
      if (listing.searchTokens === searchTokens) continue;
      await ctx.db.patch(listing._id, { searchTokens });
      updated += 1;
    }
    if (page.isDone) await setReleaseBackfillReady(ctx, 'listingSearchReadyAt', true);
    else {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillListingSearchTokens.run, {
        cursor: page.continueCursor,
      });
    }
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
