import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { messagePresets } from './lib/presets';
import { checkRateLimit } from './lib/rateLimit';
import { hasInspectionAccess } from './lib/inspectionAccess';

const iso = (ms: number) => new Date(ms).toISOString();
const THREAD_LIST_LIMIT = 100;
const MESSAGE_HISTORY_LIMIT = 200;

function toClient(thread: Doc<'messageThreads'>, viewerId?: string, summary = false) {
  const sourceMessages = summary ? thread.messages.slice(-1) : thread.messages;
  return {
    id: thread._id,
    listingId: thread.listingGameId,
    listingKind: thread.listingKind ?? 'vehicle',
    listingTitle: thread.listingTitle,
    classifiedSection: thread.classifiedSection,
    vehicleId: thread.vehicleGameId,
    buyerId: thread.buyerId,
    buyerName: thread.buyerName,
    sellerId: thread.sellerId,
    sellerName: thread.sellerName,
    createdAt: iso(thread.createdAt),
    updatedAt: iso(thread.updatedAt),
    unreadCount: viewerId
      ? thread.messages.filter((message) => message.senderId !== viewerId && !message.readByIds.includes(viewerId)).length
      : 0,
    messages: sourceMessages.map((m) => ({
      id: m.id,
      presetId: m.presetId,
      text: m.text,
      senderId: m.senderId,
      senderName: m.senderName,
      sentAt: iso(m.sentAt),
      readByIds: m.readByIds as string[],
    })),
  };
}

// Girişli oyuncunun dahil olduğu tüm konuşmalar.
export const myThreads = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const asBuyer = await ctx.db
      .query('messageThreads')
      .withIndex('by_buyer_updatedAt', (q) => q.eq('buyerId', player._id))
      .order('desc')
      .take(THREAD_LIST_LIMIT);
    const asSeller = await ctx.db
      .query('messageThreads')
      .withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', player._id))
      .order('desc')
      .take(THREAD_LIST_LIMIT);
    return [...asBuyer, ...asSeller]
      .filter((t) => !(t.hiddenForIds ?? []).includes(player._id))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, THREAD_LIST_LIMIT)
      .map((thread) => toClient(thread, player._id, true));
  },
});

// Sohbeti kullanıcının listesinden gizler (karşı taraf etkilenmez; yeni mesajda geri döner).
export const deleteThread = mutation({
  args: { threadId: v.id('messageThreads') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return;
    if (player._id !== thread.buyerId && player._id !== thread.sellerId) throw new Error('Bu konuşmayı silemezsiniz.');
    const hidden = thread.hiddenForIds ?? [];
    if (!hidden.includes(player._id)) await ctx.db.patch(thread._id, { hiddenForIds: [...hidden, player._id] });
  },
});

// Belirli bir ilan için girişli oyuncunun konuşması.
export const getThread = query({
  args: { listingGameId: v.string(), buyerId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const thread = await ctx.db
      .query('messageThreads')
      .withIndex('by_listing_buyer', (q) =>
        q.eq('listingGameId', args.listingGameId).eq('buyerId', (args.buyerId ?? player._id) as Id<'players'>),
      )
      .unique();
    if (thread && thread.buyerId !== player._id && thread.sellerId !== player._id) return null;
    return thread ? toClient(thread, player._id) : null;
  },
});

// İlan için konuşma açar (yoksa). Talep eden alıcı olur; satıcı yalnızca var olanı açabilir.
export const ensureThread = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const existing = await ctx.db
      .query('messageThreads')
      .withIndex('by_listing_buyer', (q) => q.eq('listingGameId', args.listingGameId).eq('buyerId', player._id))
      .unique();
    if (existing) return existing._id;

    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const classifiedListing = vehicleListing ? null : await ctx.db
      .query('classifiedListings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const listing = vehicleListing ?? classifiedListing;
    if (!listing || listing.status !== 'active') throw new Error('Mesajlaşma için aktif ilan bulunamadı.');
    if (listing.sellerId === player._id) throw new Error('Mesajlaşılacak alıcı bulunamadı.');

    const now = Date.now();
    return ctx.db.insert('messageThreads', {
      listingGameId: args.listingGameId,
      listingKind: vehicleListing ? 'vehicle' : 'classified',
      listingTitle: vehicleListing ? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}` : classifiedListing!.title,
      classifiedSection: classifiedListing?.section,
      vehicleGameId: vehicleListing?.vehicleGameId,
      buyerId: player._id,
      buyerName: player.displayName,
      sellerId: listing.sellerId,
      sellerName: listing.sellerName,
      messages: [],
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const sendPreset = mutation({
  args: { threadId: v.id('messageThreads'), presetId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'sendPreset', 20, 60_000);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new Error('Konuşma bulunamadı.');
    if (player._id !== thread.buyerId && player._id !== thread.sellerId) throw new Error('Bu konuşmaya mesaj gönderemezsiniz.');
    const audience = player._id === thread.sellerId ? 'seller' : 'buyer';
    const preset = messagePresets.find((p) => p.id === args.presetId);
    if (!preset || preset.audience !== audience) throw new Error('Bu hazır mesaj rolünüz için kullanılamaz.');
    if (preset.requiresInspection) {
      if (audience !== 'buyer' || thread.listingKind === 'classified') throw new Error('Bu mesaj için ekspertiz raporu gereklidir.');
      if (!(await hasInspectionAccess(ctx, thread.listingGameId, player._id))) {
        throw new Error('Bu mesaj için önce ekspertiz raporunu açmalısınız.');
      }
    }

    const now = Date.now();
    const message = {
      id: `message-${crypto.randomUUID()}`,
      presetId: preset.id,
      text: preset.text,
      senderId: player._id,
      senderName: player.displayName,
      sentAt: now,
      readByIds: [player._id as string],
    };
    // Yeni mesaj: gizlenmiş taraflarda sohbet tekrar görünür olsun.
    await ctx.db.patch(thread._id, {
      updatedAt: now,
      messages: [...thread.messages, message].slice(-MESSAGE_HISTORY_LIMIT),
      hiddenForIds: [],
    });

    // karşı tarafa bildirim
    const recipientId = audience === 'seller' ? thread.buyerId : thread.sellerId;
    if (recipientId !== 'system-market') {
      await ctx.db.insert('notifications', { playerId: recipientId as Id<'players'>, listingGameId: thread.listingGameId, vehicleGameId: thread.vehicleGameId, type: 'message', title: 'Yeni mesaj', message: `${player.displayName}: ${preset.text}`, read: false, createdAt: now });
    }
  },
});

export const markRead = mutation({
  args: { threadId: v.id('messageThreads') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return;
    if (player._id !== thread.buyerId && player._id !== thread.sellerId) return;
    const messages = thread.messages.map((m) =>
      m.readByIds.includes(player._id) ? m : { ...m, readByIds: [...m.readByIds, player._id] },
    );
    await ctx.db.patch(thread._id, { messages });
  },
});
