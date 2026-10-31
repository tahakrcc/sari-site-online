import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { requireAdmin } from './lib/admin';
import { isSystemUsername } from './lib/systemAccounts';
import { insertNotification } from './lib/commonCounters';

const MAX_OPTIONS = 6;
// Duyuru bildirimi tek mutation'da değil, cursor ile zincirlenen partiler hâlinde
// yazılır. Böylece oyuncu sayısı ne olursa olsun hiç kimse yayının dışında kalmaz.
const BROADCAST_PAGE_SIZE = 100;
const announcementClientValidator = v.object({
  id: v.id('announcements'), title: v.string(), body: v.string(), kind: v.union(v.literal('info'), v.literal('poll')),
  options: v.array(v.string()), counts: v.array(v.number()), totalVotes: v.number(), myVote: v.optional(v.number()),
  createdAt: v.number(), createdByName: v.string(),
});

// Aktif duyurular + (anketse) oy dağılımı ve girişli oyuncunun oyu.
// Ana sayfanın en üstündeki duyuru kartı bunu okur.
export const active = query({
  args: {},
  returns: v.array(announcementClientValidator),
  handler: async (ctx) => {
    const viewer = await currentPlayer(ctx);
    const items = await ctx.db
      .query('announcements')
      .withIndex('by_active', (q) => q.eq('active', true))
      .order('desc')
      .take(5);

    return await Promise.all(
      items.map(async (item) => {
        const options = item.options ?? [];
        const myVote = viewer && item.kind === 'poll' ? (await ctx.db.query('announcementVotes').withIndex('by_announcement_player', (q) => q.eq('announcementId', item._id).eq('playerId', viewer._id)).unique())?.optionIndex : undefined;
        return {
          id: item._id,
          title: item.title,
          body: item.body,
          kind: item.kind,
          options,
          counts: item.pollCounts ?? options.map(() => 0),
          totalVotes: item.totalVotes ?? 0,
          myVote,
          createdAt: item.createdAt,
          createdByName: item.createdByName,
        };
      }),
    );
  },
});

// Yönetim panelinde tüm duyurular (kapalılar dahil) ve oy sayıları.
export const listAll = query({
  args: {},
  returns: v.union(v.null(), v.array(announcementClientValidator.extend({ active: v.boolean() }))),
  handler: async (ctx) => {
    try {
      await requireAdmin(ctx);
    } catch {
      return null;
    }
    const items = await ctx.db.query('announcements').withIndex('by_created').order('desc').take(100);
    return await Promise.all(
      items.map(async (item) => {
        const options = item.options ?? [];
        return {
          id: item._id,
          title: item.title,
          body: item.body,
          kind: item.kind,
          active: item.active,
          options,
          counts: item.pollCounts ?? options.map(() => 0),
          totalVotes: item.totalVotes ?? 0,
          createdAt: item.createdAt,
          createdByName: item.createdByName,
        };
      }),
    );
  },
});

// Duyuru/anket oluşturur ve tüm oyunculara bildirim gönderir.
export const create = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    kind: v.union(v.literal('info'), v.literal('poll')),
    options: v.optional(v.array(v.string())),
    notify: v.optional(v.boolean()),
  },
  returns: v.id('announcements'),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const title = args.title.trim().slice(0, 90);
    const body = args.body.trim().slice(0, 400);
    if (title.length < 3 || body.length < 3) throw new Error('Başlık ve metin en az 3 karakter olmalıdır.');

    const options = (args.options ?? [])
      .map((option) => option.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, MAX_OPTIONS);
    if (args.kind === 'poll' && options.length < 2) {
      throw new Error('Anket için en az 2 seçenek girmelisin.');
    }

    const now = Date.now();
    const announcementId = await ctx.db.insert('announcements', {
      title,
      body,
      kind: args.kind,
      options: args.kind === 'poll' ? options : undefined,
      pollCounts: args.kind === 'poll' ? options.map(() => 0) : undefined,
      totalVotes: args.kind === 'poll' ? 0 : undefined,
      active: true,
      createdById: admin._id,
      createdByName: admin.displayName,
      createdAt: now,
    });

    if (args.notify !== false) {
      await ctx.scheduler.runAfter(0, internal.announcements.notifyBatch, {
        announcementId,
        title: args.kind === 'poll' ? `Oylama: ${title}` : title,
        message: args.kind === 'poll' ? `${body} · Ana sayfadan oyunu kullanabilirsin.` : body,
      });
    }

    await ctx.db.insert('adminActions', {
      adminId: admin._id,
      adminName: admin.displayName,
      action: args.kind === 'poll' ? 'poll_create' : 'announcement',
      detail: args.kind === 'poll' ? `${options.length} seçenek` : undefined,
      note: title,
      createdAt: now,
    });
    return announcementId;
  },
});

// Duyuru bildirimini tüm oyunculara partiler hâlinde yazar. Her parti bir sonrakini
// planlar; sistem hesapları ve silinme sürecindeki hesaplar atlanır. Duyuru arada
// yayından kaldırılırsa zincir kendini durdurur.
export const notifyBatch = internalMutation({
  args: {
    announcementId: v.id('announcements'),
    title: v.string(),
    message: v.string(),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ notified: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const announcement = await ctx.db.get(args.announcementId);
    if (!announcement || !announcement.active) return { notified: 0, isDone: true };
    const page = await ctx.db.query('players').paginate({
      cursor: args.cursor ?? null,
      numItems: BROADCAST_PAGE_SIZE,
    });
    const now = Date.now();
    let notified = 0;
    for (const player of page.page) {
      if (isSystemUsername(player.username)) continue;
      if (player.accountStatus === 'deletion_pending' || player.accountStatus === 'deleted') continue;
      await insertNotification(ctx, {
        playerId: player._id,
        type: 'announcement',
        title: args.title,
        message: args.message,
        read: false,
        createdAt: now,
      });
      notified += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.announcements.notifyBatch, {
        ...args,
        cursor: page.continueCursor,
      });
    }
    return { notified, isDone: page.isDone };
  },
});

// Duyuruyu yayından kaldırır / geri alır.
export const setActive = mutation({
  args: { announcementId: v.id('announcements'), active: v.boolean() },
  returns: v.object({ active: v.boolean() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const item = await ctx.db.get(args.announcementId);
    if (!item) throw new Error('Duyuru bulunamadı.');
    await ctx.db.patch(item._id, { active: args.active, closedAt: args.active ? undefined : Date.now() });
    return { active: args.active };
  },
});

// Ankette oy kullanır. Oyuncu başına tek oy; tekrar oy verirse seçimi güncellenir.
export const vote = mutation({
  args: { announcementId: v.id('announcements'), optionIndex: v.number() },
  returns: v.object({ optionIndex: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'announcementVote', 30, 60_000);
    const item = await ctx.db.get(args.announcementId);
    if (!item || !item.active) throw new Error('Bu oylama artık açık değil.');
    if (item.kind !== 'poll') throw new Error('Bu duyuru bir oylama değil.');
    const options = item.options ?? [];
    if (!Number.isInteger(args.optionIndex) || args.optionIndex < 0 || args.optionIndex >= options.length) {
      throw new Error('Geçersiz seçenek.');
    }

    const existing = await ctx.db
      .query('announcementVotes')
      .withIndex('by_announcement_player', (q) => q.eq('announcementId', item._id).eq('playerId', player._id))
      .unique();
    if (!item.pollCounts || item.pollCounts.length !== options.length || item.totalVotes === undefined) {
      throw new Error('Bu eski anket yeniden yayınlanmalıdır.');
    }
    const nextCounts = [...item.pollCounts];
    if (existing) {
      if (existing.optionIndex !== args.optionIndex) {
        nextCounts[existing.optionIndex] = Math.max(0, nextCounts[existing.optionIndex] - 1);
        nextCounts[args.optionIndex] += 1;
      }
      await ctx.db.patch(existing._id, { optionIndex: args.optionIndex, createdAt: Date.now() });
    } else {
      nextCounts[args.optionIndex] += 1;
      await ctx.db.insert('announcementVotes', {
        announcementId: item._id,
        playerId: player._id,
        optionIndex: args.optionIndex,
        createdAt: Date.now(),
      });
    }
    await ctx.db.patch(item._id, { pollCounts: nextCounts, totalVotes: item.totalVotes + (existing ? 0 : 1) });
    return { optionIndex: args.optionIndex };
  },
});
