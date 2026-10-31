import { internalMutation } from '../functions';
import { v } from 'convex/values';

import { internal } from '../_generated/api';
import { canonicalCity } from '../../shared/city';

// Explicit, bounded migration for legacy profiles; never scheduled on startup.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('players').paginate({ cursor: args.cursor ?? null, numItems: 100 });
    let updated = 0;
    for (const player of page.page) {
      const city = canonicalCity(player.city);
      if (city !== player.city) {
        await ctx.db.patch(player._id, { city });
        updated++;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.normalizePlayerCities.run, { cursor: page.continueCursor });
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
