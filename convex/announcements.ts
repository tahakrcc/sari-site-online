import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';

const MAX_OPTIONS = 6;
const BROADCAST_LIMIT = 500;

// Aktif duyurular + (anketse) oy dağılımı ve girişli oyuncunun oyu.
// Ana sayfanın en üstündeki duyuru kartı bunu okur.
export const active = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await currentPlayer(ctx);
    const items = await ctx.db
      .query('announcements')
      .withIndex('by_active', (q) => q.eq('active', true))
      .order('desc')
      .take(5);

    return await Promise.all(
      items.map(async (item) => {
        const votes = item.kind === 'poll'
          ? await ctx.db.query('announcementVotes').withIndex('by_announcement', (q) => q.eq('announcementId', item._id)).collect()
          : [];
        const options = item.options ?? [];
        const counts = options.map((_, index) => votes.filter((vote) => vote.optionIndex === index).length);
        const myVote = viewer ? votes.find((vote) => vote.playerId === viewer._id)?.optionIndex : undefined;
        return {
          id: item._id,
          title: item.title,
          body: item.body,
          kind: item.kind,
          options,
          counts,
          totalVotes: votes.length,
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
  handler: async (ctx) => {
    const admin = await currentPlayer(ctx);
    if (!admin || admin.role !== 'admin') return null;
    const items = await ctx.db.query('announcements').withIndex('by_created').order('desc').take(100);
    return await Promise.all(
      items.map(async (item) => {
        const votes = item.kind === 'poll'
          ? await ctx.db.query('announcementVotes').withIndex('by_announcement', (q) => q.eq('announcementId', item._id)).collect()
          : [];
        const options = item.options ?? [];
        return {
          id: item._id,
          title: item.title,
          body: item.body,
          kind: item.kind,
          active: item.active,
          options,
          counts: options.map((_, index) => votes.filter((vote) => vote.optionIndex === index).length),
          totalVotes: votes.length,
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
  handler: async (ctx, args) => {
    const admin = await requirePlayer(ctx);
    if (admin.role !== 'admin') throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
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
      active: true,
      createdById: admin._id,
      createdByName: admin.displayName,
      createdAt: now,
    });

    if (args.notify !== false) {
      const players = await ctx.db.query('players').take(BROADCAST_LIMIT);
      for (const player of players) {
        await ctx.db.insert('notifications', {
          playerId: player._id,
          type: 'system',
          title: args.kind === 'poll' ? `Oylama: ${title}` : title,
          message: args.kind === 'poll' ? `${body} · Ana sayfadan oyunu kullanabilirsin.` : body,
          read: false,
          createdAt: now,
        });
      }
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

// Duyuruyu yayından kaldırır / geri alır.
export const setActive = mutation({
  args: { announcementId: v.id('announcements'), active: v.boolean() },
  handler: async (ctx, args) => {
    const admin = await requirePlayer(ctx);
    if (admin.role !== 'admin') throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
    const item = await ctx.db.get(args.announcementId);
    if (!item) throw new Error('Duyuru bulunamadı.');
    await ctx.db.patch(item._id, { active: args.active, closedAt: args.active ? undefined : Date.now() });
    return { active: args.active };
  },
});

// Ankette oy kullanır. Oyuncu başına tek oy; tekrar oy verirse seçimi güncellenir.
export const vote = mutation({
  args: { announcementId: v.id('announcements'), optionIndex: v.number() },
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
    if (existing) {
      await ctx.db.patch(existing._id, { optionIndex: args.optionIndex, createdAt: Date.now() });
    } else {
      await ctx.db.insert('announcementVotes', {
        announcementId: item._id,
        playerId: player._id,
        optionIndex: args.optionIndex,
        createdAt: Date.now(),
      });
    }
    return { optionIndex: args.optionIndex };
  },
});
