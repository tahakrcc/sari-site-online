import { mutation, query, internalMutation } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const PRUNE_BATCH = 1000;

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(50);
    return items.map((n) => ({ ...n, id: n._id }));
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .collect();
    for (const item of items) {
      if (!item.read) await ctx.db.patch(item._id, { read: true });
    }
  },
});

// Cron: 30 günden eski bildirimleri (en eskiden başlayarak, partiler halinde) siler.
// Tablonun sınırsız büyümesini önler (P6).
export const pruneOld = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - RETENTION_MS;
    const old = await ctx.db
      .query('notifications')
      .withIndex('by_created', (q) => q.lt('createdAt', cutoff))
      .take(PRUNE_BATCH);
    for (const item of old) await ctx.db.delete(item._id);
    return old.length;
  },
});
