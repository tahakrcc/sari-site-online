import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { makeFunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, QueryCtx, MutationCtx } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer, requirePlayer } from './lib/players';
import { requireSupportAdmin } from './lib/admin';
import { isAdminRole } from '../shared/roles';
import { Doc } from './_generated/dataModel';
import { checkRateLimit } from './lib/rateLimit';
import { notify } from './lib/notify';
import { syncSupportThreadSummary } from './lib/commonCounters';

const supportMessageClientValidator = v.object({
  id: v.string(),
  text: v.string(),
  senderRole: v.union(v.literal('player'), v.literal('admin')),
  sentAt: v.number(),
  readByAdmin: v.boolean(),
  readByPlayer: v.boolean(),
});
type SupportMessageClient = {
  id: string;
  text: string;
  senderRole: 'player' | 'admin';
  sentAt: number;
  readByAdmin: boolean;
  readByPlayer: boolean;
};

const supportThreadSummaryValidator = v.object({
  id: v.id('supportThreads'),
  playerId: v.id('players'),
  playerName: v.string(),
  status: v.union(v.literal('open'), v.literal('closed')),
  unreadCount: v.number(),
  lastMessage: v.union(v.null(), supportMessageClientValidator),
  updatedAt: v.string(),
});

const supportThreadClientValidator = v.object({
  _id: v.id('supportThreads'),
  _creationTime: v.number(),
  playerId: v.id('players'),
  playerName: v.string(),
  adminId: v.optional(v.id('players')),
  status: v.union(v.literal('open'), v.literal('closed')),
  hiddenForPlayerAt: v.optional(v.number()),
  unreadForAdmin: v.optional(v.number()),
  unreadForPlayer: v.optional(v.number()),
  summaryCounted: v.optional(v.boolean()),
  playerMessagesRemaining: v.number(),
  messages: v.array(supportMessageClientValidator),
  createdAt: v.number(),
  updatedAt: v.number(),
});

const batchResultValidator = v.object({ processed: v.number(), isDone: v.boolean() });

async function recentThreadMessages(ctx: QueryCtx | MutationCtx, thread: Doc<'supportThreads'>, limit = 3) {
  const rows = await ctx.db.query('supportMessages')
    .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
    .order('desc')
    .take(limit);
  const ordered = [
    ...thread.messages.slice(-limit).map((message, index) => ({
      message,
      sourceOrder: 0,
      tieBreaker: index,
    })),
    ...rows.map((message) => ({
      message: {
        id: message._id,
        text: message.text,
        senderRole: message.senderRole,
        sentAt: message.sentAt,
        readByAdmin: message.readByAdmin,
        readByPlayer: message.readByPlayer,
      },
      // Eski gömülü mesajlar tabloya taşınmadan önce oluşmuştur; aynı sentAt
      // değerinde yeni tablo satırı her zaman daha yenidir.
      sourceOrder: 1,
      tieBreaker: message._creationTime,
    })),
  ].sort((a, b) => a.message.sentAt - b.message.sentAt
    || a.sourceOrder - b.sourceOrder
    || a.tieBreaker - b.tieBreaker)
    .slice(-limit);
  return ordered.map(({ message }) => message);
}

function playerMessagesRemaining(messages: { senderRole: 'player' | 'admin' }[]) {
  let consecutive = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].senderRole === 'admin') break;
    consecutive += 1;
  }
  return Math.max(0, 3 - consecutive);
}

async function threadSummary(ctx: QueryCtx, thread: Doc<'supportThreads'>, viewer: 'admin' | 'player') {
  const latestRow = await ctx.db.query('supportMessages')
    .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
    .order('desc')
    .first();
  const legacyLast = thread.messages[thread.messages.length - 1] ?? null;
  const lastMessage = latestRow && (!legacyLast || latestRow.sentAt >= legacyLast.sentAt)
    ? { id: latestRow._id, text: latestRow.text, senderRole: latestRow.senderRole, sentAt: latestRow.sentAt, readByAdmin: latestRow.readByAdmin, readByPlayer: latestRow.readByPlayer }
    : legacyLast;
  return {
    id: thread._id,
    playerId: thread.playerId,
    playerName: thread.playerName,
    status: thread.status,
    unreadCount: viewer === 'admin'
      ? thread.unreadForAdmin ?? thread.messages.filter((message) => message.senderRole === 'player' && !message.readByAdmin).length
      : thread.unreadForPlayer ?? thread.messages.filter((message) => message.senderRole === 'admin' && !message.readByPlayer).length,
    lastMessage,
    updatedAt: new Date(thread.updatedAt).toISOString(),
  };
}

export const allThreadsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(supportThreadSummaryValidator),
  handler: async (ctx, args) => {
    try { await requireSupportAdmin(ctx); } catch {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db.query('supportThreads')
      .withIndex('by_updatedAt')
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((thread) => threadSummary(ctx, thread, 'admin'))) };
  },
});

export const myThreadsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(supportThreadSummaryValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('supportThreads')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const visible = result.page.filter((thread) => thread.hiddenForPlayerAt === undefined);
    return { ...result, page: await Promise.all(visible.map((thread) => threadSummary(ctx, thread, 'player'))) };
  },
});

// Eski mağaza sürümleri sayfalı endpoint'ten önce bu iki sorguyu kullanıyordu.
// Bunları kaldırmak aktif cihazlarda "public function bulunamadı" hatasına yol
// açar. Sonuçları sınırlı tutup güncel yetki ve görünürlük kurallarıyla üretiriz.
export const getAllThreads = query({
  args: {},
  returns: v.array(supportThreadSummaryValidator),
  handler: async (ctx) => {
    try { await requireSupportAdmin(ctx); } catch { return []; }
    const threads = await ctx.db.query('supportThreads').withIndex('by_updatedAt').order('desc').take(100);
    return await Promise.all(threads.map((thread) => threadSummary(ctx, thread, 'admin')));
  },
});

export const getMyThreads = query({
  args: {},
  returns: v.array(supportThreadSummaryValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const threads = await ctx.db.query('supportThreads')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(100);
    return await Promise.all(
      threads
        .filter((thread) => thread.hiddenForPlayerAt === undefined)
        .map((thread) => threadSummary(ctx, thread, 'player')),
    );
  },
});

export const getThread = query({
  args: { threadId: v.id('supportThreads') },
  returns: v.union(v.null(), supportThreadClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    
    if (isAdminRole(player.role)) {
      await requireSupportAdmin(ctx);
    } else if (thread.playerId !== player._id || thread.hiddenForPlayerAt !== undefined) return null;
    const messages = await recentThreadMessages(ctx, thread);
    return { ...thread, messages, playerMessagesRemaining: playerMessagesRemaining(messages) };
  }
});

export const messagesPaged = query({
  args: { threadId: v.id('supportThreads'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(supportMessageClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return { page: [], isDone: true, continueCursor: '' };
    if (isAdminRole(player.role)) {
      try { await requireSupportAdmin(ctx); } catch { return { page: [], isDone: true, continueCursor: '' }; }
    } else if (thread.playerId !== player._id || thread.hiddenForPlayerAt !== undefined) {
      return { page: [], isDone: true, continueCursor: '' };
    }

    const cursor = args.paginationOpts.cursor;
    if (cursor?.startsWith('legacy:')) {
      const parsedEnd = Number(cursor.slice('legacy:'.length));
      const end = Number.isSafeInteger(parsedEnd) ? Math.min(Math.max(parsedEnd, 0), thread.messages.length) : thread.messages.length;
      const start = Math.max(0, end - args.paginationOpts.numItems);
      return {
        page: thread.messages.slice(start, end).reverse(),
        isDone: start === 0,
        continueCursor: start === 0 ? '' : `legacy:${start}`,
      };
    }

    const result = await ctx.db.query('supportMessages')
      .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const page: SupportMessageClient[] = result.page.map((message) => ({
      id: message._id,
      text: message.text,
      senderRole: message.senderRole,
      sentAt: message.sentAt,
      readByAdmin: message.readByAdmin,
      readByPlayer: message.readByPlayer,
    }));
    if (!result.isDone || thread.messages.length === 0) return { ...result, page };

    const remaining = Math.max(0, args.paginationOpts.numItems - page.length);
    const legacyStart = Math.max(0, thread.messages.length - remaining);
    page.push(...thread.messages.slice(legacyStart).reverse());
    return {
      page,
      isDone: legacyStart === 0,
      continueCursor: legacyStart === 0 ? '' : `legacy:${legacyStart}`,
    };
  },
});

export const ensureThread = mutation({
  args: {},
  returns: v.id('supportThreads'),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    
    // Açık olan talebi bul
    const existing = await ctx.db.query('supportThreads')
      .withIndex('by_player_status', q => q.eq('playerId', player._id).eq('status', 'open'))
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
      summaryCounted: true,
      createdAt: now,
      updatedAt: now
    });
  }
});

export const sendMessage = mutation({
  args: { threadId: v.id('supportThreads'), text: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new Error('Talep bulunamadı.');
    
    const isAdmin = isAdminRole(player.role);
    if (isAdmin) await requireSupportAdmin(ctx);
    if (!isAdmin && thread.playerId !== player._id) throw new Error('Bu talebe mesaj yazamazsınız.');
    if (thread.status === 'closed') throw new Error('Bu destek talebi yönetici tarafından kapatıldı.');
    if (!isAdmin) {
      const messages = await recentThreadMessages(ctx, thread);
      if (playerMessagesRemaining(messages) === 0) {
        throw new Error('3 mesaj hakkınızı kullandınız. Yeniden yazabilmek için yönetici yanıtını bekleyin.');
      }
    }
    await checkRateLimit(ctx, player._id, 'supportMessage', 30, 60_000);
    
    const text = args.text.trim().slice(0, 500);
    if (!text) return null;
    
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
    const nextUnreadForAdmin = isAdmin ? (thread.unreadForAdmin ?? 0) : (thread.unreadForAdmin ?? 0) + 1;
    const nextUnreadForPlayer = isAdmin ? (thread.unreadForPlayer ?? 0) + 1 : (thread.unreadForPlayer ?? 0);
    await ctx.db.patch(thread._id, {
      updatedAt: now,
      adminId: isAdmin ? player._id : thread.adminId,
      unreadForAdmin: nextUnreadForAdmin,
      unreadForPlayer: nextUnreadForPlayer,
    });
    await syncSupportThreadSummary(ctx, thread, nextUnreadForAdmin, nextUnreadForPlayer);
    
    if (isAdmin) {
      await notify(ctx, { playerId: thread.playerId, type: 'support_message', title: 'Destek Yanıtı', message: 'Destek talebinize yeni bir yanıt geldi.', data: { url: `/support/${thread._id}` }, now });
    } else {
      const recipients = thread.adminId
        ? [thread.adminId]
        : [...await ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'owner')).collect(), ...await ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'admin')).collect()].map((admin) => admin._id);
      for (const adminId of [...new Set(recipients)]) {
        await notify(ctx, { playerId: adminId, type: 'support_message', title: 'Yeni destek mesajı', message: `${player.displayName} destek talebine mesaj yazdı.`, data: { url: `/support/${thread._id}` }, now });
      }
    }
    return null;
  }
});

export const closeThread = mutation({
  args: { threadId: v.id('supportThreads') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requirePlayer(ctx);
    await requireSupportAdmin(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new Error('Talep bulunamadı.');
    if (thread.status === 'closed') return null;
    const now = Date.now();
    const nextUnreadForPlayer = (thread.unreadForPlayer ?? 0) + 1;
    await ctx.db.patch(thread._id, {
      status: 'closed',
      adminId: admin._id,
      unreadForPlayer: nextUnreadForPlayer,
      updatedAt: now,
    });
    await syncSupportThreadSummary(ctx, thread, thread.unreadForAdmin ?? 0, nextUnreadForPlayer);
    await notify(ctx, {
      playerId: thread.playerId,
      type: 'support_message',
      title: 'Destek talebi kapatıldı',
      message: 'Destek talebiniz yönetici tarafından kapatıldı.',
      data: { url: `/support/${thread._id}` },
      now,
    });
    return null;
  },
});

export const hideClosedThread = mutation({
  args: { threadId: v.id('supportThreads') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread || thread.playerId !== player._id) throw new Error('Talep bulunamadı.');
    if (thread.status !== 'closed') throw new Error('Yalnızca kapatılmış destek talepleri silinebilir.');
    await ctx.db.patch(thread._id, { hiddenForPlayerAt: Date.now() });
    return null;
  },
});

export const markRead = mutation({
  args: { threadId: v.id('supportThreads') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    
    const isAdmin = isAdminRole(player.role);
    if (isAdmin) await requireSupportAdmin(ctx);
    if (!isAdmin && thread.playerId !== player._id) return null;
    
    const messages = thread.messages.map(m => {
      if (isAdmin && m.senderRole === 'player') return { ...m, readByAdmin: true };
      if (!isAdmin && m.senderRole === 'admin') return { ...m, readByPlayer: true };
      return m;
    });
    
    const nextUnreadForAdmin = isAdmin ? 0 : thread.unreadForAdmin ?? 0;
    const nextUnreadForPlayer = isAdmin ? thread.unreadForPlayer ?? 0 : 0;
    await ctx.db.patch(thread._id, {
      messages,
      unreadForAdmin: nextUnreadForAdmin,
      unreadForPlayer: nextUnreadForPlayer,
    });
    await syncSupportThreadSummary(ctx, thread, nextUnreadForAdmin, nextUnreadForPlayer);
    await ctx.scheduler.runAfter(0, internal.support.markReadBatch, {
      threadId: thread._id,
      isAdmin,
    });
    return null;
  }
});

export const markReadBatch = internalMutation({
  args: { threadId: v.id('supportThreads'), isAdmin: v.boolean(), cursor: v.optional(v.string()) },
  returns: batchResultValidator,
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
  returns: batchResultValidator,
  handler: async (ctx, args) => {
    const page = await ctx.db.query('supportThreads').paginate({ cursor: args.cursor ?? null, numItems: 25 });
    for (const thread of page.page) {
      if (thread.unreadForAdmin !== undefined && thread.unreadForPlayer !== undefined) continue;
      await ctx.scheduler.runAfter(0, backfillThreadUnreadReference, { threadId: thread._id });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.support.backfillUnreadCounters, { cursor: page.continueCursor });
    return { processed: page.page.length, isDone: page.isDone };
  },
});

const backfillThreadUnreadReference = makeFunctionReference<
  'mutation',
  { threadId: Doc<'supportThreads'>['_id']; cursor?: string; unreadForAdmin?: number; unreadForPlayer?: number },
  { processed: number; isDone: boolean }
>('support:backfillThreadUnread');

export const backfillThreadUnread = internalMutation({
  args: {
    threadId: v.id('supportThreads'),
    cursor: v.optional(v.string()),
    unreadForAdmin: v.optional(v.number()),
    unreadForPlayer: v.optional(v.number()),
  },
  returns: batchResultValidator,
  handler: async (ctx, args) => {
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return { processed: 0, isDone: true };
    const firstPage = !args.cursor;
    let unreadForAdmin = args.unreadForAdmin ?? (firstPage
      ? thread.messages.filter((message) => message.senderRole === 'player' && !message.readByAdmin).length
      : 0);
    let unreadForPlayer = args.unreadForPlayer ?? (firstPage
      ? thread.messages.filter((message) => message.senderRole === 'admin' && !message.readByPlayer).length
      : 0);
    const page = await ctx.db.query('supportMessages')
      .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
      .paginate({ cursor: args.cursor ?? null, numItems: 100 });
    unreadForAdmin += page.page.filter((message) => message.senderRole === 'player' && !message.readByAdmin).length;
    unreadForPlayer += page.page.filter((message) => message.senderRole === 'admin' && !message.readByPlayer).length;
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, backfillThreadUnreadReference, {
        threadId: thread._id,
        cursor: page.continueCursor,
        unreadForAdmin,
        unreadForPlayer,
      });
    } else {
      await ctx.db.patch(thread._id, { unreadForAdmin, unreadForPlayer });
    }
    return { processed: page.page.length, isDone: page.isDone };
  },
});
