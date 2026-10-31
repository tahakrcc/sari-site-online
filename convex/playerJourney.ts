import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { requirePlayer } from './lib/players';
import { requireAdmin } from './lib/admin';
import { recordNextDayReturn } from './lib/playerJourney';
import schema from './schema';

export const recordOpen = mutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await recordNextDayReturn(ctx, player._id, Date.now());
    return null;
  },
});

export const recentCohorts = query({
  args: {}, returns: v.array(schema.doc('journeyDaily')),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return ctx.db.query('journeyDaily').withIndex('by_day').order('desc').take(30);
  },
});
