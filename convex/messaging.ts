import { internalMutation, mutation } from './functions';
import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { messagePresets } from './lib/presets';
import { checkRateLimit } from './lib/rateLimit';
import { hasInspectionAccess } from './lib/inspectionAccess';
import { blockedPlayerIds } from './lib/blocks';
import { systemMarketAdmin } from './lib/systemAccounts';
import { syncMessageThreadSummary } from './lib/commonCounters';
import { notify } from './lib/notify';
import { internal } from './_generated/api';
import { sellerReplyDelayMs } from '../shared/systemSellerPolicy';

const iso = (ms: number) => new Date(ms).toISOString();
const THREAD_LIST_LIMIT = 100;

const threadMessageClientValidator = v.object({
  id: v.string(),
  presetId: v.string(),
  text: v.string(),
  senderId: v.string(),
  senderName: v.string(),
  sentAt: v.string(),
  readByIds: v.array(v.string()),
  listingGameId: v.optional(v.string()),
  listingTitle: v.optional(v.string()),
});

const threadClientValidator = v.object({
  id: v.id('messageThreads'),
  participant1Id: v.string(),
  participant2Id: v.string(),
  otherId: v.optional(v.string()),
  otherName: v.optional(v.string()),
  createdAt: v.string(),
  updatedAt: v.string(),
  unreadCount: v.number(),
  messages: v.array(threadMessageClientValidator),
  otherAvatar: v.optional(v.string()),
  otherFrame: v.optional(v.string()),
  otherBadge: v.optional(v.string()),
  activeListingGameId: v.optional(v.string()),
});

// Sistem (bot) satıcının, alıcının hazır sorusuna vereceği otomatik yanıt eşlemesi.
const AUTO_SELLER_REPLY: Record<string, string> = {
  hello: 'available_yes',
  still_available: 'available_yes',
  last_price: 'final_price',
  negotiable: 'some_negotiation',
  inspection_request: 'inspection_allowed',
  review_offer: 'send_offer',
  thanks: 'seller_thanks',
  inspection_damage: 'some_negotiation',
  engine_worse: 'some_negotiation',
  discount_after_inspection: 'some_negotiation',
};
type ThreadMessage = {
  id: string;
  presetId: string;
  text: string;
  senderId: string;
  senderName: string;
  sentAt: number;
  readByIds: string[];
  listingGameId?: string;
  listingTitle?: string;
};

function getOrderedParticipants(idA: string, nameA: string, idB: string, nameB: string) {
  if (idA < idB) return { p1Id: idA, p1Name: nameA, p2Id: idB, p2Name: nameB };
  return { p1Id: idB, p1Name: nameB, p2Id: idA, p2Name: nameA };
}

function isNewerThread(candidate: Doc<'messageThreads'>, current: Doc<'messageThreads'>) {
  if (candidate.updatedAt !== current.updatedAt) return candidate.updatedAt > current.updatedAt;
  return candidate._creationTime > current._creationTime;
}

function newestThread(threads: Doc<'messageThreads'>[]) {
  return threads.reduce<Doc<'messageThreads'> | null>(
    (newest, thread) => (!newest || isNewerThread(thread, newest) ? thread : newest),
    null,
  );
}

async function threadsForPair(ctx: QueryCtx, participant1Id: string, participant2Id: string) {
  return ctx.db
    .query('messageThreads')
    .withIndex('by_pair', (q) => q.eq('participant1Id', participant1Id).eq('participant2Id', participant2Id))
    .order('desc')
    .take(THREAD_LIST_LIMIT);
}

async function toClient(ctx: QueryCtx, thread: Doc<'messageThreads'>, viewerId?: string, summary = false) {
  const sourceMessages = summary ? thread.messages.slice(-1) : thread.messages;
  let otherAvatar, otherFrame, otherBadge, otherId, otherName;

  if (viewerId) {
    otherId = thread.participant1Id === viewerId ? thread.participant2Id : thread.participant1Id;
    otherName = thread.participant1Id === viewerId ? thread.participant2Name : thread.participant1Name;
    if (otherId && !otherId.startsWith('system-')) {
      const otherPlayer = await ctx.db.get(otherId as Id<'players'>);
      if (otherPlayer) {
        otherAvatar = otherPlayer.avatarStyle;
        otherFrame = otherPlayer.profileFrame;
        otherBadge = otherPlayer.equippedBadgeId;
        otherName = (otherPlayer.gallery?.name ?? otherPlayer.displayName); // in case it changed
      }
    }
  }

  return {
    id: thread._id,
    participant1Id: thread.participant1Id,
    participant2Id: thread.participant2Id,
    otherId,
    otherName,
    createdAt: iso(thread.createdAt),
    updatedAt: iso(thread.updatedAt),
    unreadCount: viewerId
      ? viewerId === thread.participant1Id
        ? thread.participant1UnreadCount ?? thread.messages.filter((message: ThreadMessage) => message.senderId !== viewerId && !message.readByIds.includes(viewerId)).length
        : thread.participant2UnreadCount ?? thread.messages.filter((message: ThreadMessage) => message.senderId !== viewerId && !message.readByIds.includes(viewerId)).length
      : 0,
    messages: sourceMessages.map((m: ThreadMessage) => ({
      id: m.id,
      presetId: m.presetId,
      text: m.text,
      senderId: m.senderId,
      senderName: m.senderName,
      sentAt: iso(m.sentAt),
      readByIds: m.readByIds as string[],
      listingGameId: m.listingGameId,
      listingTitle: m.listingTitle,
    })),
    otherAvatar,
    otherFrame,
    otherBadge,
    activeListingGameId: thread.activeListingGameId,
  };
}

async function visibleThreadPage(ctx: QueryCtx, player: Doc<'players'>, threads: Doc<'messageThreads'>[]) {
  const participantIds = threads.map((thread) => thread.participant1Id === player._id ? thread.participant2Id : thread.participant1Id);
  const blockedIds = await blockedPlayerIds(ctx, player._id, participantIds);
  const visible = threads.filter((thread) => {
    if ((thread.hiddenForIds ?? []).includes(player._id)) return false;
    const otherId = thread.participant1Id === player._id ? thread.participant2Id : thread.participant1Id;
    return !blockedIds.has(otherId);
  });
  const newestByParticipant = new Map<string, Doc<'messageThreads'>>();
  for (const thread of visible) {
    const otherId = thread.participant1Id === player._id ? thread.participant2Id : thread.participant1Id;
    const current = newestByParticipant.get(otherId);
    if (!current || isNewerThread(thread, current)) newestByParticipant.set(otherId, thread);
  }
  return Promise.all([...newestByParticipant.values()].map((thread) => toClient(ctx, thread, player._id, true)));
}

export const myThreadsAsParticipant1Paged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(threadClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('messageThreads')
      .withIndex('by_p1_updatedAt', (q) => q.eq('participant1Id', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await visibleThreadPage(ctx, player, result.page) };
  },
});

export const myThreadsAsParticipant2Paged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(threadClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('messageThreads')
      .withIndex('by_p2_updatedAt', (q) => q.eq('participant2Id', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await visibleThreadPage(ctx, player, result.page) };
  },
});

// Backward compatibility for store builds released before the conversation list
// was split into participant-specific paginated queries. Keep this public query
// until those builds are no longer supported.
export const myThreads = query({
  args: {},
  returns: v.array(threadClientValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const [asParticipant1, asParticipant2] = await Promise.all([
      ctx.db.query('messageThreads')
        .withIndex('by_p1_updatedAt', (q) => q.eq('participant1Id', player._id))
        .order('desc')
        .take(THREAD_LIST_LIMIT),
      ctx.db.query('messageThreads')
        .withIndex('by_p2_updatedAt', (q) => q.eq('participant2Id', player._id))
        .order('desc')
        .take(THREAD_LIST_LIMIT),
    ]);
    const newest = [...asParticipant1, ...asParticipant2]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, THREAD_LIST_LIMIT);
    return visibleThreadPage(ctx, player, newest);
  },
});

export const threadMessagesPaged = query({
  args: { threadId: v.id('messageThreads'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(threadMessageClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    const thread = player ? await ctx.db.get(args.threadId) : null;
    if (!player || !thread || (player._id !== thread.participant1Id && player._id !== thread.participant2Id)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    if (!thread.messagesNormalizedAt) {
      const end = args.paginationOpts.cursor ? Number(args.paginationOpts.cursor) : thread.messages.length;
      const safeEnd = Number.isSafeInteger(end) ? Math.min(Math.max(end, 0), thread.messages.length) : thread.messages.length;
      const start = Math.max(0, safeEnd - args.paginationOpts.numItems);
      const page = thread.messages.slice(start, safeEnd).reverse().map((message: ThreadMessage) => ({
        ...message,
        sentAt: iso(message.sentAt),
      }));
      return { page, isDone: start === 0, continueCursor: start === 0 ? '' : String(start) };
    }
    const result = await ctx.db.query('marketMessages')
      .withIndex('by_thread_sentAt', (q) => q.eq('threadId', thread._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((message) => ({
        id: message.messageId,
        presetId: message.presetId,
        text: message.text,
        senderId: message.senderId,
        senderName: message.senderName,
        sentAt: iso(message.sentAt),
        readByIds: message.readByIds,
        listingGameId: message.listingGameId,
        listingTitle: message.listingTitle,
      })),
    };
  },
});

async function normalizeLegacyMessages(ctx: MutationCtx, thread: Doc<'messageThreads'>, now: number) {
  if (thread.messagesNormalizedAt) return;
  for (const message of thread.messages as ThreadMessage[]) {
    const existing = await ctx.db.query('marketMessages')
      .withIndex('by_thread_messageId', (q) => q.eq('threadId', thread._id).eq('messageId', message.id))
      .unique();
    if (!existing) await ctx.db.insert('marketMessages', {
      threadId: thread._id,
      messageId: message.id,
      presetId: message.presetId,
      text: message.text,
      senderId: message.senderId,
      senderName: message.senderName,
      sentAt: message.sentAt,
      readByIds: message.readByIds,
      listingGameId: message.listingGameId,
      listingTitle: message.listingTitle,
    });
  }
  const p1Unread = thread.messages.filter((message: ThreadMessage) => message.senderId !== thread.participant1Id && !message.readByIds.includes(thread.participant1Id)).length;
  const p2Unread = thread.messages.filter((message: ThreadMessage) => message.senderId !== thread.participant2Id && !message.readByIds.includes(thread.participant2Id)).length;
  await ctx.db.patch(thread._id, {
    messagesNormalizedAt: now,
    participant1UnreadCount: p1Unread,
    participant2UnreadCount: p2Unread,
    messages: thread.messages.slice(-3),
  });
}

export const deleteThread = mutation({
  args: { threadId: v.id('messageThreads') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) throw new ConvexError('Bu konuşmayı silemezsiniz.');
    const hidden = thread.hiddenForIds ?? [];
    if (!hidden.includes(player._id)) await ctx.db.patch(thread._id, { hiddenForIds: [...hidden, player._id] });
    return null;
  },
});

export const getThread = query({
  args: { otherPlayerId: v.string() },
  returns: v.union(v.null(), threadClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;

    const systemAdmin = args.otherPlayerId.startsWith('system-') ? await systemMarketAdmin(ctx) : null;
    const resolvedOtherPlayerId = systemAdmin?._id ?? args.otherPlayerId;
    const { p1Id, p2Id } = getOrderedParticipants(player._id, '', resolvedOtherPlayerId, '');
    const thread = newestThread(await threadsForPair(ctx, p1Id, p2Id));

    if (thread && !args.otherPlayerId.startsWith('system-')) {
      if ((await blockedPlayerIds(ctx, player._id, [resolvedOtherPlayerId])).has(resolvedOtherPlayerId)) return null;
    }
    return thread ? toClient(ctx, thread, player._id) : null;
  },
});

export const ensureThread = mutation({
  args: { otherPlayerId: v.string(), listingGameId: v.optional(v.string()) },
  returns: v.id('messageThreads'),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const isSystem = args.otherPlayerId.startsWith('system-');
    if (isSystem) {
      if (!args.listingGameId) throw new ConvexError('Sistem Pazarı konuşması için ilan seçilmelidir.');
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId!)).unique();
      if (!listing || listing.sellerType !== 'system') throw new ConvexError('Sistem Pazarı ilanı bulunamadı.');
      if (listing.category === 'scrap' || listing.sellerId === 'system-scrap') {
        throw new ConvexError('Hurdalık ilanlarında mesajlaşma ve pazarlık kapalıdır.');
      }
    }
    const otherPlayer = isSystem
      ? await systemMarketAdmin(ctx)
      : await ctx.db.get(args.otherPlayerId as Id<'players'>);
    if (!otherPlayer) throw new ConvexError(isSystem ? 'Sistem Pazarı mesajlarını yönetecek admin hesabı bulunamadı.' : 'Kullanıcı bulunamadı.');
    const resolvedOtherPlayerId = otherPlayer._id;
    if (player._id === resolvedOtherPlayerId) throw new ConvexError('Kendinizle mesajlaşamazsınız.');
    const otherDisplayName = isSystem ? 'Sistem Pazarı' : (otherPlayer.gallery?.name ?? otherPlayer.displayName);

    const { p1Id, p1Name, p2Id, p2Name } = getOrderedParticipants(
      player._id, (player.gallery?.name ?? player.displayName),
      resolvedOtherPlayerId, otherDisplayName
    );

    const existing = newestThread(await threadsForPair(ctx, p1Id, p2Id));

    if (existing) {
      // Unhide if hidden
      if ((existing.hiddenForIds ?? []).includes(player._id)) {
        await ctx.db.patch(existing._id, {
          hiddenForIds: (existing.hiddenForIds ?? []).filter((id: string) => id !== player._id),
          activeListingGameId: args.listingGameId ?? existing.activeListingGameId,
        });
      } else if (args.listingGameId && args.listingGameId !== existing.activeListingGameId) {
        await ctx.db.patch(existing._id, { activeListingGameId: args.listingGameId });
      }
      return existing._id;
    }

    if (!isSystem) {
      const [blockedByMe, blockedByOther] = await Promise.all([
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', resolvedOtherPlayerId)).unique(),
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', resolvedOtherPlayerId).eq('blockedId', player._id)).unique(),
      ]);
      if (blockedByMe || blockedByOther) throw new ConvexError('Engellenen oyuncularla mesajlaşılamaz.');
    }

    const now = Date.now();
    return ctx.db.insert('messageThreads', {
      participant1Id: p1Id,
      participant2Id: p2Id,
      participant1Name: p1Name,
      participant2Name: p2Name,
      activeListingGameId: args.listingGameId,
      messages: [],
      messagesNormalizedAt: now,
      participant1UnreadCount: 0,
      participant2UnreadCount: 0,
      summaryCounted: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const sendPreset = mutation({
  args: {
    threadId: v.id('messageThreads'),
    presetId: v.string(),
    listingGameId: v.optional(v.string())
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'sendPreset', 20, 60_000);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new ConvexError('Konuşma bulunamadı.');
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) throw new ConvexError('Bu konuşmaya mesaj gönderemezsiniz.');
    const listingForManualReply = args.listingGameId
      ? await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId!)).unique() : null;
    const isSystemAdminReply = listingForManualReply?.sellerType === 'system'
      && (player.role === 'admin' || player.role === 'owner');

    // Spam check: ard arda 3 mesaj engeli
    const lastThree = thread.messages.slice(-3);
    if (!isSystemAdminReply && lastThree.length === 3 && lastThree.every((m: ThreadMessage) => m.senderId === player._id)) {
      throw new ConvexError('Ard arda en fazla 3 mesaj gönderebilirsiniz. Lütfen karşı tarafın yanıt vermesini bekleyin.');
    }

    const otherId = player._id === thread.participant1Id ? thread.participant2Id : thread.participant1Id;

    if (!otherId.startsWith('system-')) {
      const [blockedByMe, blockedByOther] = await Promise.all([
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', otherId as Id<'players'>)).unique(),
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', otherId as Id<'players'>).eq('blockedId', player._id)).unique(),
      ]);
      if (blockedByMe || blockedByOther) throw new ConvexError('Engellenen oyuncularla mesajlaşılamaz.');
    }

    const preset = messagePresets.find((p) => p.id === args.presetId);
    if (!preset) throw new ConvexError('Geçersiz hazır mesaj.');

    let listingTitle;
    let vehicleGameId;
    const activeListingGameId = args.listingGameId ?? thread.activeListingGameId;
    const inspectionDecision = preset.id === 'inspection_allowed' || preset.id === 'inspection_denied';
    const inspectionMessage = preset.id === 'inspection_request' || inspectionDecision;
    if (activeListingGameId) {
      const vehicleListing = await ctx.db
        .query('listings')
        .withIndex('by_gameId', (q) => q.eq('gameId', activeListingGameId))
        .unique();
      if (vehicleListing) {
        if (vehicleListing.category === 'scrap' || vehicleListing.sellerId === 'system-scrap') {
          throw new ConvexError('Hurdalık ilanlarında mesajlaşma ve pazarlık kapalıdır.');
        }
        const expectedAudience = (
          (vehicleListing.sellerType === 'player' && vehicleListing.sellerId === player._id) ||
          (vehicleListing.sellerType === 'system' && (player.role === 'admin' || player.role === 'owner'))
        ) ? 'seller' : 'buyer';
        if (preset.audience !== expectedAudience) throw new ConvexError('Bu hazır mesaj işlemdeki rolünüze uygun değil.');
        listingTitle = vehicleListing.title ?? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}`;
        vehicleGameId = vehicleListing.vehicleGameId;
        if (inspectionMessage && vehicleListing.status !== 'active') throw new ConvexError('İlan artık aktif değil.');
        if (inspectionMessage) {
          const buyerId = inspectionDecision ? otherId : player._id;
          const sellerId = inspectionDecision ? player._id : otherId;
          const systemAdmin = vehicleListing.sellerType === 'system' ? await systemMarketAdmin(ctx) : null;
          const expectedSellerId = systemAdmin?._id ?? vehicleListing.sellerId;
          if (expectedSellerId !== sellerId || buyerId.startsWith('system-')) {
            throw new ConvexError('Ekspertiz izni yalnızca ilan sahibi ve ilgili alıcı arasında verilebilir.');
          }
          const existing = await ctx.db.query('inspectionPermissions')
            .withIndex('by_listing_buyer', q => q.eq('listingGameId', vehicleListing.gameId).eq('buyerId', buyerId as Id<'players'>)).unique();
          if (inspectionDecision && (!existing || existing.status !== 'pending' || existing.sellerId !== player._id)) {
            throw new ConvexError('Yanıtlanacak bir ekspertiz isteği bulunamadı.');
          }
          if (!inspectionDecision && existing?.status === 'pending') {
            throw new ConvexError('Ekspertiz isteğiniz için satıcının yanıtı bekleniyor.');
          }
          if (!inspectionDecision && existing?.status === 'approved') {
            throw new ConvexError('Satıcı zaten ekspertize izin verdi.');
          }
          const status = inspectionDecision ? preset.id === 'inspection_allowed' ? 'approved' : 'denied' : 'pending';
          if (existing) await ctx.db.patch(existing._id, { status, sellerId: sellerId as Id<'players'>, updatedAt: Date.now() });
          else await ctx.db.insert('inspectionPermissions', { listingGameId: vehicleListing.gameId, buyerId: buyerId as Id<'players'>, sellerId: sellerId as Id<'players'>, status, updatedAt: Date.now() });
          if (inspectionDecision && vehicleListing.sellerType === 'system')
            await ctx.db.insert('systemSellerActions', { listingGameId: vehicleListing.gameId, kind: 'inspection',
              actor: 'admin', outcome: status, reason: `${player.gallery?.name ?? player.displayName} ekspertiz iznini manuel yanıtladı.`,
              buyerId: buyerId as Id<'players'>, threadId: thread._id, createdAt: Date.now() });
        }
      }
    }
    if (inspectionMessage && !listingTitle) throw new ConvexError('Ekspertiz isteği için geçerli bir ilan seçin.');

    if (preset.requiresInspection) {
      if (!activeListingGameId) throw new ConvexError('Bu mesaj için bir ilan seçilmelidir.');
      if (!(await hasInspectionAccess(ctx, activeListingGameId, player._id))) {
        throw new ConvexError('Bu mesaj için önce ekspertiz raporunu açmalısınız.');
      }
    }

    const now = Date.now();
    await normalizeLegacyMessages(ctx, thread, now);
    const message = {
      id: `message-${crypto.randomUUID()}`,
      presetId: preset.id,
      text: preset.text,
      senderId: player._id,
      senderName: (player.gallery?.name ?? player.displayName),
      sentAt: now,
      readByIds: [player._id as string],
      listingGameId: activeListingGameId,
      listingTitle,
    };

    // Eski bot konuşmalarıyla geriye dönük uyumluluk korunur. Yeni Sistem Pazarı
    // konuşmaları gerçek admin hesabına yönlendirildiği için otomatik cevap üretmez.
    const messagesToAppend: typeof thread.messages = [message];
    if (otherId.startsWith('system-') && preset.audience === 'buyer') {
      const listingSold = activeListingGameId
        ? (await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', activeListingGameId)).unique())?.status !== 'active'
        : false;
      const replyId = listingSold ? 'sold' : (AUTO_SELLER_REPLY[preset.id] ?? 'seller_thanks');
      const replyPreset = messagePresets.find((p) => p.id === replyId);
      if (replyPreset) {
        messagesToAppend.push({
          id: `message-${crypto.randomUUID()}`,
          presetId: replyPreset.id,
          text: replyPreset.text,
          senderId: otherId,
          senderName: 'İlan Sahibi',
          sentAt: now + 1,
          readByIds: [otherId as string],
          listingGameId: activeListingGameId,
          listingTitle,
        });
      }
    }

    for (const appended of messagesToAppend) {
      await ctx.db.insert('marketMessages', {
        threadId: thread._id,
        messageId: appended.id,
        presetId: appended.presetId,
        text: appended.text,
        senderId: appended.senderId,
        senderName: appended.senderName,
        sentAt: appended.sentAt,
        readByIds: appended.readByIds,
        listingGameId: appended.listingGameId,
        listingTitle: appended.listingTitle,
      });
    }
    let participant1UnreadCount = thread.participant1UnreadCount
      ?? thread.messages.filter((stored: ThreadMessage) => stored.senderId !== thread.participant1Id && !stored.readByIds.includes(thread.participant1Id)).length;
    let participant2UnreadCount = thread.participant2UnreadCount
      ?? thread.messages.filter((stored: ThreadMessage) => stored.senderId !== thread.participant2Id && !stored.readByIds.includes(thread.participant2Id)).length;
    for (const appended of messagesToAppend) {
      if (appended.senderId !== thread.participant1Id) participant1UnreadCount += 1;
      if (appended.senderId !== thread.participant2Id) participant2UnreadCount += 1;
    }
    await ctx.db.patch(thread._id, {
      updatedAt: now + 1,
      messages: [...thread.messages, ...messagesToAppend].slice(-3),
      messagesNormalizedAt: now,
      participant1UnreadCount,
      participant2UnreadCount,
      hiddenForIds: [],
      activeListingGameId,
    });
    await syncMessageThreadSummary(ctx, thread, participant1UnreadCount, participant2UnreadCount);

    if (otherId && !otherId.startsWith('system-')) {
      await notify(ctx, {
        playerId: otherId as Id<'players'>,
        listingGameId: activeListingGameId,
        vehicleGameId,
        type: 'message',
        title: preset.id === 'inspection_request' ? 'Ekspertiz izni istendi'
          : inspectionDecision ? 'Ekspertiz izni yanıtlandı' : 'Yeni mesaj',
        message: `${(player.gallery?.name ?? player.displayName)}: ${preset.text}`,
        data: { url: inspectionMessage && activeListingGameId
          ? `/conversation/${player._id}?listingId=${encodeURIComponent(activeListingGameId)}`
          : `/conversation/${player._id}` },
        now,
      });
    }
    if (activeListingGameId && preset.audience === 'buyer' && preset.id !== 'not_interested') {
      const activeListing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', activeListingGameId)).unique();
      if (activeListing?.sellerType === 'system' && activeListing.status === 'active') {
        const settings = await ctx.db.query('systemSellerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
        if (settings?.enabled) {
          if (preset.id === 'inspection_request' && settings.autoInspection) await ctx.scheduler.runAfter(3_000,
            internal.systemSeller.approveInspection, { listingGameId: activeListingGameId, buyerId: player._id, threadId: thread._id });
          else if (preset.id !== 'inspection_request') await ctx.scheduler.runAfter(
            sellerReplyDelayMs(message.id, settings.minimumReplySeconds, settings.maximumReplySeconds),
            internal.systemSeller.replyToMessage, { listingGameId: activeListingGameId, threadId: thread._id, messageId: message.id });
        }
      }
    }
    return null;
  },
});

export const sendSystemSellerMessage = internalMutation({
  args: { listingGameId: v.string(), buyerId: v.id('players'), presetId: v.string(), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { listingGameId, buyerId, presetId, text }) => {
    const [listing, buyer, seller] = await Promise.all([
      ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique(),
      ctx.db.get(buyerId), systemMarketAdmin(ctx),
    ]);
    if (!listing || listing.status !== 'active' || listing.sellerType !== 'system' || !buyer || !seller || text.length > 240) return null;
    const control = await ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', listingGameId)).unique();
    if (control?.mode === 'manual') return null;
    const { p1Id, p1Name, p2Id, p2Name } = getOrderedParticipants(buyerId, buyer.displayName, seller._id, 'Sistem Pazarı');
    const existing = newestThread(await ctx.db.query('messageThreads').withIndex('by_pair', q =>
      q.eq('participant1Id', p1Id).eq('participant2Id', p2Id)).order('desc').take(THREAD_LIST_LIMIT));
    const now = Date.now();
    const threadId = existing?._id ?? await ctx.db.insert('messageThreads', { participant1Id: p1Id, participant1Name: p1Name,
      participant2Id: p2Id, participant2Name: p2Name, activeListingGameId: listingGameId, messages: [],
      messagesNormalizedAt: now, participant1UnreadCount: 0, participant2UnreadCount: 0,
      summaryCounted: true, createdAt: now, updatedAt: now });
    const thread = existing ?? await ctx.db.get(threadId);
    if (!thread) return null;
    const message = { id: `message-${crypto.randomUUID()}`, presetId, text, senderId: seller._id as string,
      senderName: 'Sistem Pazarı', sentAt: now, readByIds: [seller._id as string], listingGameId,
      listingTitle: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}` };
    await ctx.db.insert('marketMessages', { threadId, messageId: message.id, presetId, text,
      senderId: message.senderId, senderName: message.senderName, sentAt: now, readByIds: message.readByIds,
      listingGameId, listingTitle: message.listingTitle });
    const nextP1 = (thread.participant1UnreadCount ?? 0) + (p1Id === buyerId ? 1 : 0);
    const nextP2 = (thread.participant2UnreadCount ?? 0) + (p2Id === buyerId ? 1 : 0);
    await ctx.db.patch(threadId, { updatedAt: now, activeListingGameId: listingGameId,
      messages: [...thread.messages, message].slice(-3), participant1UnreadCount: nextP1,
      participant2UnreadCount: nextP2, hiddenForIds: [] });
    await syncMessageThreadSummary(ctx, thread, nextP1, nextP2);
    await notify(ctx, { playerId: buyerId, listingGameId, vehicleGameId: listing.vehicleGameId, type: 'message',
      title: 'Sistem Pazarı yanıtladı', message: text, data: { url: `/conversation/${seller._id}?listingId=${encodeURIComponent(listingGameId)}` }, now });
    return null;
  },
});

export const markRead = mutation({
  args: { threadId: v.id('messageThreads') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) return null;
    const messages = thread.messages.map((m: ThreadMessage) =>
      m.readByIds.includes(player._id) ? m : { ...m, readByIds: [...m.readByIds, player._id] },
    );
    const nextP1Unread = player._id === thread.participant1Id ? 0 : thread.participant1UnreadCount ?? 0;
    const nextP2Unread = player._id === thread.participant2Id ? 0 : thread.participant2UnreadCount ?? 0;
    await ctx.db.patch(thread._id, {
      messages,
      participant1UnreadCount: nextP1Unread,
      participant2UnreadCount: nextP2Unread,
    });
    await syncMessageThreadSummary(ctx, thread, nextP1Unread, nextP2Unread);
    return null;
  },
});
