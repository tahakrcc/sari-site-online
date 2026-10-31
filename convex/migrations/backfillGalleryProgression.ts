import { internalMutation } from '../functions';
import { v } from 'convex/values';

import { internal } from '../_generated/api';
import { materializeGalleryProgression } from '../../shared/galleryProgression';

// Idempotent, bounded preservation of pre-existing rights. Old galleries stay
// readable before this runs. No automatic production execution is registered.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('players').paginate({ cursor: args.cursor ?? null, numItems: 100 });
    let updated = 0;
    for (const owner of page.page) {
      if (!owner.gallery || owner.gallery.progressionVersion === 1) continue;
      await ctx.db.patch(owner._id, { gallery: { ...owner.gallery, ...materializeGalleryProgression(owner) } });
      updated += 1;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.backfillGalleryProgression.run, { cursor: page.continueCursor });
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
