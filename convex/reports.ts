import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';

export const REPORT_REASONS = [
  'Yanıltıcı bilgi / sahte ilan',
  'Yanlış kategori veya konum',
  'Uygunsuz içerik',
  'Fiyat gerçekçi değil',
  'Dolandırıcılık şüphesi',
  'Diğer',
];

// Bir ilanı şikâyet eder (oyuncu başına ilan başına bir kez).
export const submit = mutation({
  args: {
    listingGameId: v.string(),
    listingKind: v.union(v.literal('vehicle'), v.literal('classified')),
    reason: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!REPORT_REASONS.includes(args.reason)) throw new Error('Geçersiz şikâyet nedeni.');
    const existing = (
      await ctx.db.query('reports').withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId)).collect()
    ).some((r) => r.reporterId === player._id);
    if (existing) throw new Error('Bu ilanı zaten şikâyet ettiniz.');
    await ctx.db.insert('reports', {
      listingGameId: args.listingGameId,
      listingKind: args.listingKind,
      reporterId: player._id,
      reason: args.reason,
      note: args.note?.trim().slice(0, 300) || undefined,
      status: 'open',
      createdAt: Date.now(),
    });
  },
});

// Girişli oyuncunun bu ilanı şikâyet edip etmediği.
export const didReport = query({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    const items = await ctx.db
      .query('reports')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    return items.some((r) => r.reporterId === player._id);
  },
});

// Admin: açık şikâyetler (ilan bilgisiyle).
export const openReports = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player || player.role !== 'admin') return [];
    const items = (await ctx.db.query('reports').collect()).filter((r) => r.status === 'open');
    const enriched = await Promise.all(
      items
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (r) => {
          let listingTitle = r.listingGameId;
          let listingActive = false;
          if (r.listingKind === 'vehicle') {
            const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', r.listingGameId)).unique();
            if (l) { listingTitle = `${l.brand} ${l.model} ${l.trim}`; listingActive = l.status === 'active'; }
          } else {
            const l = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', r.listingGameId)).unique();
            if (l) { listingTitle = l.title; listingActive = l.status === 'active'; }
          }
          return { id: r._id, listingGameId: r.listingGameId, listingKind: r.listingKind, reason: r.reason, note: r.note, createdAt: r.createdAt, listingTitle, listingActive };
        }),
    );
    return enriched;
  },
});

// Admin: şikâyeti incelendi olarak işaretler.
export const markReviewed = mutation({
  args: { reportId: v.id('reports') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin şikâyet kapatabilir.');
    await ctx.db.patch(args.reportId, { status: 'reviewed' });
  },
});
