import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer, requirePlayer } from './lib/players';
import schema from './schema';
import { markNotificationCounterRead, removeNotificationCounter } from './lib/commonCounters';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const PRUNE_BATCH = 1000;
const NOTIFICATION_MUTATION_BATCH = 200;

// App Store'daki 1.0.2 istemcisi sayfalı uçtan önce bu sorguyu kullanıyordu.
// Yeni istemci `minePaged` ile tüm geçmişi yükler; bu uyumluluk yüzeyi eski
// davranışı korumak için yalnızca en güncel 100 bildirimi döndürür.
export const mine = query({
  args: {},
  returns: v.array(schema.doc('notifications').extend({ id: v.id('notifications') })),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(100);
    return items.map((notification) => ({ ...notification, id: notification._id }));
  },
});

// Tam bildirim geçmişi cursor ile yüklenir; hiçbir kayıt ilk 100 ile kesilmez.
export const minePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(schema.doc('notifications').extend({ id: v.id('notifications') })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((notification) => ({ ...notification, id: notification._id })) };
  },
});

// Ön plandaki kısa bildirim bandı geçmişi sayfalı olarak indirmez.
export const latestForBanner = query({
  args: {},
  returns: v.array(schema.doc('notifications')),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    return ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(8);
  },
});

const unreadStateValidator = v.object({ id: v.id('notifications'), read: v.boolean() });

// Başlıktaki rozet de ilk 100 bildirime bağlı kalmaz. İstemci yalnızca küçük
// `{id, read}` satırlarını sayfa sayfa tüketir; bildirim metinleri taşınmaz.
export const unreadStatePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(unreadStateValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((notification) => ({ id: notification._id, read: notification.read })) };
  },
});

export const unreadSummary = query({
  args: {},
  returns: v.object({ unreadCount: v.number() }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { unreadCount: 0 };
    const row = await ctx.db.query('playerMessageCenterSummaries')
      .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
      .unique();
    return { unreadCount: row?.unreadNotifications ?? 0 };
  },
});

// Okunmamışları okundu işaretler. İstemci bir kez başlatır; kalan partileri
// sunucu kuyruğu cursor ile tamamlar.
export const markAllRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await ctx.scheduler.runAfter(0, internal.notifications.markAllReadBatch, { playerId: player._id });
    return null;
  },
});

export const markAllReadBatch = internalMutation({
  args: { playerId: v.id('players'), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const result = await ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', args.playerId))
      .paginate({ cursor: args.cursor ?? null, numItems: NOTIFICATION_MUTATION_BATCH });
    for (const item of result.page) if (!item.read) {
      await markNotificationCounterRead(ctx, item);
      await ctx.db.patch(item._id, { read: true });
    }
    if (!result.isDone) await ctx.scheduler.runAfter(0, internal.notifications.markAllReadBatch, {
      playerId: args.playerId,
      cursor: result.continueCursor,
    });
    return null;
  },
});

// Tek bir bildirimi okundu işaretler.
export const markRead = mutation({
  args: { notificationId: v.id('notifications') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const item = await ctx.db.get(args.notificationId);
    if (!item || item.playerId !== player._id) throw new Error('Bildirim bulunamadı.');
    if (!item.read) {
      await markNotificationCounterRead(ctx, item);
      await ctx.db.patch(item._id, { read: true });
    }
    return null;
  },
});

// Oyuncunun tüm bildirimlerini siler. İstemci bir kez başlatır; kalan partileri
// sunucu kuyruğu sonuna kadar tamamlar.
export const removeAll = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await ctx.scheduler.runAfter(0, internal.notifications.removeAllBatch, { playerId: player._id });
    return null;
  },
});

export const removeAllBatch = internalMutation({
  args: { playerId: v.id('players') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const items = await ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', args.playerId))
      .take(NOTIFICATION_MUTATION_BATCH);
    for (const item of items) {
      await removeNotificationCounter(ctx, item);
      await ctx.db.delete(item._id);
    }
    if (items.length === NOTIFICATION_MUTATION_BATCH) {
      await ctx.scheduler.runAfter(0, internal.notifications.removeAllBatch, { playerId: args.playerId });
    }
    return null;
  },
});

// Tek bir bildirimi siler.
export const remove = mutation({
  args: { notificationId: v.id('notifications') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const item = await ctx.db.get(args.notificationId);
    if (!item || item.playerId !== player._id) throw new Error('Bildirim bulunamadı.');
    await removeNotificationCounter(ctx, item);
    await ctx.db.delete(item._id);
    return null;
  },
});

// Cron: 30 günden eski bildirimleri (en eskiden başlayarak, partiler halinde) siler.
// Tablonun sınırsız büyümesini önler (P6).
export const pruneOld = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - RETENTION_MS;
    const old = await ctx.db
      .query('notifications')
      .withIndex('by_created', (q) => q.lt('createdAt', cutoff))
      .take(PRUNE_BATCH);
    for (const item of old) {
      await removeNotificationCounter(ctx, item);
      await ctx.db.delete(item._id);
    }
    return old.length;
  },
});
