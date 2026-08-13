import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { messagePresets } from './lib/presets';
import { checkRateLimit } from './lib/rateLimit';

const iso = (ms: number) => new Date(ms).toISOString();

function toClient(thread: Doc<'messageThreads'>) {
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
    messages: thread.messages.map((m) => ({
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
      .withIndex('by_buyer', (q) => q.eq('buyerId', player._id))
      .collect();
    const asSeller = await ctx.db
      .query('messageThreads')
      .withIndex('by_seller', (q) => q.eq('sellerId', player._id))
      .collect();
    return [...asBuyer, ...asSeller]
      .filter((t) => !(t.hiddenForIds ?? []).includes(player._id))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(toClient);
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
    const threads = await ctx.db
      .query('messageThreads')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    const thread = threads.find((t) => (t.buyerId === player._id || t.sellerId === player._id) && (!args.buyerId || t.buyerId === args.buyerId));
    return thread ? toClient(thread) : null;
  },
});

// İlan için konuşma açar (yoksa). Talep eden alıcı olur; satıcı yalnızca var olanı açabilir.
export const ensureThread = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const threads = await ctx.db
      .query('messageThreads')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    const existing = threads.find((t) => t.buyerId === player._id || t.sellerId === player._id);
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
    if (preset.requiresInspection) throw new Error('Ekspertiz gerektiren mesajlar sonraki aşamada etkinleşecek.');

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
    await ctx.db.patch(thread._id, { updatedAt: now, messages: [...thread.messages, message], hiddenForIds: [] });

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
