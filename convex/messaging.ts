import { v } from 'convex/values';
import { mutation, query, QueryCtx } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { messagePresets } from './lib/presets';
import { checkRateLimit } from './lib/rateLimit';
import { hasInspectionAccess } from './lib/inspectionAccess';
import { blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();
const THREAD_LIST_LIMIT = 100;
const MESSAGE_HISTORY_LIMIT = 200;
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
        otherName = otherPlayer.displayName; // in case it changed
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
      ? thread.messages.filter((message: ThreadMessage) => message.senderId !== viewerId && !message.readByIds.includes(viewerId)).length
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
  };
}

export const myThreads = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];

    const asP1 = await ctx.db
      .query('messageThreads')
      .withIndex('by_p1_updatedAt', (q) => q.eq('participant1Id', player._id))
      .order('desc')
      .take(THREAD_LIST_LIMIT);

    const asP2 = await ctx.db
      .query('messageThreads')
      .withIndex('by_p2_updatedAt', (q) => q.eq('participant2Id', player._id))
      .order('desc')
      .take(THREAD_LIST_LIMIT);

    const blockedIds = await blockedPlayerIds(ctx, player._id);
    const visibleThreads = [...asP1, ...asP2]
      .filter((t) => !(t.hiddenForIds ?? []).includes(player._id))
      .filter((t) => {
        const otherId = t.participant1Id === player._id ? t.participant2Id : t.participant1Id;
        return !blockedIds.has(otherId);
      });

    const latestThreadByParticipant = new Map<string, Doc<'messageThreads'>>();
    for (const thread of visibleThreads) {
      const otherId = thread.participant1Id === player._id ? thread.participant2Id : thread.participant1Id;
      const current = latestThreadByParticipant.get(otherId);
      if (!current || isNewerThread(thread, current)) latestThreadByParticipant.set(otherId, thread);
    }

    const validThreads = [...latestThreadByParticipant.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, THREAD_LIST_LIMIT);

    return Promise.all(validThreads.map((thread) => toClient(ctx, thread, player._id, true)));
  },
});

export const deleteThread = mutation({
  args: { threadId: v.id('messageThreads') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return;
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) throw new Error('Bu konuşmayı silemezsiniz.');
    const hidden = thread.hiddenForIds ?? [];
    if (!hidden.includes(player._id)) await ctx.db.patch(thread._id, { hiddenForIds: [...hidden, player._id] });
  },
});

export const getThread = query({
  args: { otherPlayerId: v.string() },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;

    const { p1Id, p2Id } = getOrderedParticipants(player._id, '', args.otherPlayerId, '');
    const thread = newestThread(await threadsForPair(ctx, p1Id, p2Id));

    if (thread && !args.otherPlayerId.startsWith('system-')) {
      if ((await blockedPlayerIds(ctx, player._id)).has(args.otherPlayerId)) return null;
    }
    return thread ? toClient(ctx, thread, player._id) : null;
  },
});

export const ensureThread = mutation({
  args: { otherPlayerId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player._id === args.otherPlayerId) throw new Error('Kendinizle mesajlaşamazsınız.');

    const isSystem = args.otherPlayerId.startsWith('system-');
    const otherPlayer = isSystem ? null : await ctx.db.get(args.otherPlayerId as Id<'players'>);
    if (!isSystem && !otherPlayer) throw new Error('Kullanıcı bulunamadı.');

    const otherDisplayName = isSystem ? 'Sistem Yöneticisi' : otherPlayer!.displayName;

    const { p1Id, p1Name, p2Id, p2Name } = getOrderedParticipants(
      player._id, player.displayName,
      args.otherPlayerId, otherDisplayName
    );

    const existing = newestThread(await threadsForPair(ctx, p1Id, p2Id));

    if (existing) {
      // Unhide if hidden
      if ((existing.hiddenForIds ?? []).includes(player._id)) {
        await ctx.db.patch(existing._id, {
          hiddenForIds: (existing.hiddenForIds ?? []).filter((id: string) => id !== player._id)
        });
      }
      return existing._id;
    }

    if (!isSystem) {
      const [blockedByMe, blockedByOther] = await Promise.all([
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', args.otherPlayerId as Id<'players'>)).unique(),
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', args.otherPlayerId as Id<'players'>).eq('blockedId', player._id)).unique(),
      ]);
      if (blockedByMe || blockedByOther) throw new Error('Engellenen oyuncularla mesajlaşılamaz.');
    }

    const now = Date.now();
    return ctx.db.insert('messageThreads', {
      participant1Id: p1Id,
      participant2Id: p2Id,
      participant1Name: p1Name,
      participant2Name: p2Name,
      messages: [],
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
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'sendPreset', 20, 60_000);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) throw new Error('Konuşma bulunamadı.');
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) throw new Error('Bu konuşmaya mesaj gönderemezsiniz.');

    // Spam check: ard arda 3 mesaj engeli
    const lastThree = thread.messages.slice(-3);
    if (lastThree.length === 3 && lastThree.every((m: ThreadMessage) => m.senderId === player._id)) {
      throw new Error('Ard arda en fazla 3 mesaj gönderebilirsiniz. Lütfen karşı tarafın yanıt vermesini bekleyin.');
    }

    const otherId = player._id === thread.participant1Id ? thread.participant2Id : thread.participant1Id;

    if (!otherId.startsWith('system-')) {
      const [blockedByMe, blockedByOther] = await Promise.all([
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', otherId as Id<'players'>)).unique(),
        ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', otherId as Id<'players'>).eq('blockedId', player._id)).unique(),
      ]);
      if (blockedByMe || blockedByOther) throw new Error('Engellenen oyuncularla mesajlaşılamaz.');
    }

    const preset = messagePresets.find((p) => p.id === args.presetId);
    if (!preset) throw new Error('Geçersiz hazır mesaj.');

    let listingTitle;
    let vehicleGameId;
    if (args.listingGameId) {
      const vehicleListing = await ctx.db
        .query('listings')
        .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId!))
        .unique();
      if (vehicleListing) {
        listingTitle = vehicleListing.title ?? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}`;
        vehicleGameId = vehicleListing.vehicleGameId;
      }
    }

    if (preset.requiresInspection) {
      if (!args.listingGameId) throw new Error('Bu mesaj için bir ilan seçilmelidir.');
      if (!(await hasInspectionAccess(ctx, args.listingGameId, player._id))) {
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
      listingGameId: args.listingGameId,
      listingTitle,
    };

    await ctx.db.patch(thread._id, {
      updatedAt: now,
      messages: [...thread.messages, message].slice(-MESSAGE_HISTORY_LIMIT),
      hiddenForIds: [],
    });

    if (otherId && !otherId.startsWith('system-')) {
      await ctx.db.insert('notifications', {
        playerId: otherId as Id<'players'>,
        listingGameId: args.listingGameId,
        vehicleGameId,
        type: 'message',
        title: 'Yeni mesaj',
        message: `${player.displayName}: ${preset.text}`,
        read: false,
        createdAt: now
      });
    }
  },
});

export const markRead = mutation({
  args: { threadId: v.id('messageThreads') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return;
    if (player._id !== thread.participant1Id && player._id !== thread.participant2Id) return;
    const messages = thread.messages.map((m: ThreadMessage) =>
      m.readByIds.includes(player._id) ? m : { ...m, readByIds: [...m.readByIds, player._id] },
    );
    await ctx.db.patch(thread._id, { messages });
  },
});
