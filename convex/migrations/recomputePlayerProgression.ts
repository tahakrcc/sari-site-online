import { v } from 'convex/values';

import { internal } from '../_generated/api';
import { internalMutation } from '../_generated/server';
import { syncListingGalleryFields } from '../lib/galleryDenorm';
import { xpPatch } from '../lib/xp';

// XP eğrisi yumuşatıldığında mevcut hesapların seviyesini bir sonraki XP
// hareketini beklemeden günceller. İş cursor ile küçük partiler hâlinde ilerler
// ve tekrar çalıştırıldığında aynı sonucu üretir.
const BATCH_SIZE = 50;

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('players').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH_SIZE,
    });
    let updated = 0;

    for (const player of page.page) {
      const next = xpPatch(
        player.xp,
        player.profileFrame,
        [],
        player.unlockedAvatarStyles,
        player.level,
        player.role,
        player.unlockedProfileFrames,
      );
      const changed = player.xp !== next.xp
        || player.level !== next.level
        || player.levelTitle !== next.levelTitle
        || player.profileFrame !== next.profileFrame
        || JSON.stringify(player.unlockedProfileFrames ?? []) !== JSON.stringify(next.unlockedProfileFrames)
        || JSON.stringify(player.unlockedAvatarStyles ?? []) !== JSON.stringify(next.unlockedAvatarStyles);
      if (!changed) continue;

      await ctx.db.patch(player._id, next);
      if (player.gallery) await syncListingGalleryFields(ctx, player._id);
      updated += 1;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.recomputePlayerProgression.run, {
        cursor: page.continueCursor,
      });
    }
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
