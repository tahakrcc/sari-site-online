import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer, requirePlayer } from './lib/players';
import { requireAdmin } from './lib/admin';
import { isAdminRole } from '../shared/roles';
import { Id } from './_generated/dataModel';

async function threadMessages(ctx: Parameters<typeof currentPlayer>[0], thread: any) {
  const rows = await ctx.db.query('supportMessages')
    .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
    .order('desc')
    .take(500);
  return [
    ...thread.messages,
    ...rows.map((message) => ({ id: message._id, ...message })),
  ].sort((a, b) => a.sentAt - b.sentAt);
}

// Tüm destek talepleri (Sadece admin için)
export const getAllThreads = query({
  args: {},
  handler: async (ctx) => {
    try {
      await requireAdmin(ctx);
    } catch {
      return [];
    }
    
    const threads = await ctx.db.query('supportThreads').order('desc').take(100);
    return Promise.all(threads.map(async (t) => {
      const latestRow = await ctx.db.query('supportMessages').withIndex('by_thread_sentAt', (q) => q.eq('threadId', t._id)).order('desc').first();
      const legacyLast = t.messages[t.messages.length - 1] ?? null;
      const lastMessage = latestRow && (!legacyLast || latestRow.sentAt >= legacyLast.sentAt) ? { id: latestRow._id, ...latestRow } : legacyLast;
      return ({
      id: t._id,
      playerId: t.playerId,
      playerName: t.playerName,
      status: t.status,
      unreadCount: t.unreadForAdmin ?? t.messages.filter(m => m.senderRole === 'player' && !m.readByAdmin).length,
      lastMessage,
      updatedAt: new Date(t.updatedAt).toISOString()
    }); }));
  }
});

// Kendi destek talepleri (Oyuncu için)
export const getMyThreads = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    
    const threads = await ctx.db.query('supportThreads').withIndex('by_player', q => q.eq('playerId', player._id)).order('desc').take(100);
    return Promise.all(threads.map(async (t) => {
      const latestRow = await ctx.db.query('supportMessages').withIndex('by_thread_sentAt', (q) => q.eq('threadId', t._id)).order('desc').first();
      const legacyLast = t.messages[t.messages.length - 1] ?? null;
      const lastMessage = latestRow && (!legacyLast || latestRow.sentAt >= legacyLast.sentAt) ? { id: latestRow._id, ...latestRow } : legacyLast;
      return ({
      id: t._id,
      playerId: t.playerId,
      playerName: t.playerName,
      status: t.status,
      unreadCount: t.unreadForPlayer ?? t.messages.filter(m => m.senderRole === 'admin' && !m.readByPlayer).length,
      lastMessage,
      updatedAt: new Date(t.updatedAt).toISOString()
    }); }));
  }
});

export const getThread = query({
  args: { threadId: v.id('supportThreads') },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    
    if (isAdminRole(player.role)) {
      await requireAdmin(ctx);
    } else if (thread.playerId !== player._id) return null;
    return { ...thread, messages: await threadMessages(ctx, thread) };
  }
});

export const ensureThread = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    
    // Açık olan talebi bul
    const existing = await ctx.db.query('supportThreads')
      .withIndex('by_player', q => q.eq('playerId', player._id))
      .filter(q => q.eq(q.field('status'), 'open'))
      .unique();
      
    if (existing) return existing._id;
    
    const now = Date.now();
    return ctx.db.insert('supportThreads', {
      playerId: player._id,
      playerName: player.displayName,
      status: 'open',
      messages: [],
      unreadForAdmin: 0,
      unreadForPlayer: 0,
      createdAt: now,
      updatedAt: now
    });
  }
});

export const sendMessage = mutation({
  args: { threadId: v.id('supportThreads'), text: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new Error('Talep bulunamadı.');
    
    const isAdmin = isAdminRole(player.role);
    if (isAdmin) await requireAdmin(ctx);
    if (!isAdmin && thread.playerId !== player._id) throw new Error('Bu talebe mesaj yazamazsınız.');
    
    const text = args.text.trim().slice(0, 500);
    if (!text) return;
    
    const now = Date.now();
    const message = {
      threadId: thread._id,
      text,
      senderRole: isAdmin ? 'admin' as const : 'player' as const,
      sentAt: now,
      readByAdmin: isAdmin,
      readByPlayer: !isAdmin
    };
    
    await ctx.db.insert('supportMessages', message);
    await ctx.db.patch(thread._id, {
      updatedAt: now,
      adminId: isAdmin ? player._id : thread.adminId,
      unreadForAdmin: isAdmin ? (thread.unreadForAdmin ?? 0) : (thread.unreadForAdmin ?? 0) + 1,
      unreadForPlayer: isAdmin ? (thread.unreadForPlayer ?? 0) + 1 : (thread.unreadForPlayer ?? 0),
    });
    
    // Bildirim gönder
    const recipientId = isAdmin ? thread.playerId : null;
    if (recipientId) {
       await ctx.db.insert('notifications', { playerId: recipientId, type: 'support_message', title: 'Destek Yanıtı', message: 'Destek talebinize yeni bir yanıt geldi.', read: false, createdAt: now });
    }
  }
});

export const markRead = mutation({
  args: { threadId: v.id('supportThreads') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return;
    
    const isAdmin = isAdminRole(player.role);
    if (isAdmin) await requireAdmin(ctx);
    if (!isAdmin && thread.playerId !== player._id) return;
    
    const messages = thread.messages.map(m => {
      if (isAdmin && m.senderRole === 'player') return { ...m, readByAdmin: true };
      if (!isAdmin && m.senderRole === 'admin') return { ...m, readByPlayer: true };
      return m;
    });
    
    await ctx.db.patch(thread._id, {
      messages,
      ...(isAdmin ? { unreadForAdmin: 0 } : { unreadForPlayer: 0 }),
    });
    await ctx.scheduler.runAfter(0, internal.support.markReadBatch, {
      threadId: thread._id,
      isAdmin,
    });
  }
});

export const markReadBatch = internalMutation({
  args: { threadId: v.id('supportThreads'), isAdmin: v.boolean(), cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query('supportMessages')
      .withIndex('by_thread_sentAt', (q) => q.eq('threadId', args.threadId))
      .paginate({ cursor: args.cursor ?? null, numItems: 100 });
    for (const message of page.page) {
      if (args.isAdmin && message.senderRole === 'player' && !message.readByAdmin) await ctx.db.patch(message._id, { readByAdmin: true });
      if (!args.isAdmin && message.senderRole === 'admin' && !message.readByPlayer) await ctx.db.patch(message._id, { readByPlayer: true });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.support.markReadBatch, {
      threadId: args.threadId,
      isAdmin: args.isAdmin,
      cursor: page.continueCursor,
    });
    return { processed: page.page.length, isDone: page.isDone };
  },
});

export const backfillUnreadCounters = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query('supportThreads').paginate({ cursor: args.cursor ?? null, numItems: 25 });
    for (const thread of page.page) {
      if (thread.unreadForAdmin !== undefined && thread.unreadForPlayer !== undefined) continue;
      const rows = await ctx.db.query('supportMessages')
        .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
        .order('desc')
        .take(500);
      await ctx.db.patch(thread._id, {
        unreadForAdmin: thread.messages.filter((m) => m.senderRole === 'player' && !m.readByAdmin).length
          + rows.filter((m) => m.senderRole === 'player' && !m.readByAdmin).length,
        unreadForPlayer: thread.messages.filter((m) => m.senderRole === 'admin' && !m.readByPlayer).length
          + rows.filter((m) => m.senderRole === 'admin' && !m.readByPlayer).length,
      });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.support.backfillUnreadCounters, { cursor: page.continueCursor });
    return { processed: page.page.length, isDone: page.isDone };
  },
});
