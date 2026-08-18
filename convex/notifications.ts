import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const PRUNE_BATCH = 1000;
// Tek "hepsini okundu" çağrısında işlenecek azami bildirim (yazma patlamasını önler).
const MARK_READ_BATCH = 200;
// Tek "tümünü sil" çağrısında silinecek azami bildirim.
const DELETE_BATCH = 200;

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(100);
    return items.map((n) => ({ ...n, id: n._id }));
  },
});

// Okunmamışları okundu işaretler. Tek mutation'da sınırsız yazma yapmamak için
// partiler halinde çalışır; kalan varsa istemci tekrar çağırabilir (remaining).
export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(MARK_READ_BATCH);
    let updated = 0;
    for (const item of items) {
      if (!item.read) {
        await ctx.db.patch(item._id, { read: true });
        updated += 1;
      }
    }
    return { updated, remaining: items.length === MARK_READ_BATCH };
  },
});

// Tek bir bildirimi okundu işaretler.
export const markRead = mutation({
  args: { notificationId: v.id('notifications') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const item = await ctx.db.get(args.notificationId);
    if (!item || item.playerId !== player._id) throw new Error('Bildirim bulunamadı.');
    if (!item.read) await ctx.db.patch(item._id, { read: true });
  },
});

// Oyuncunun tüm bildirimlerini siler. Tek mutation'da sınırsız silme yapmamak için
// partiler halinde çalışır; kalan varsa istemci tekrar çağırır (remaining).
export const removeAll = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .take(DELETE_BATCH);
    for (const item of items) await ctx.db.delete(item._id);
    return { deleted: items.length, remaining: items.length === DELETE_BATCH };
  },
});

// Tek bir bildirimi siler.
export const remove = mutation({
  args: { notificationId: v.id('notifications') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const item = await ctx.db.get(args.notificationId);
    if (!item || item.playerId !== player._id) throw new Error('Bildirim bulunamadı.');
    await ctx.db.delete(item._id);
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
