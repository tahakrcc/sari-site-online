import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';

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
    await checkRateLimit(ctx, player._id, 'submitReport', 10, 60_000);
    if (!REPORT_REASONS.includes(args.reason)) throw new Error('Geçersiz şikâyet nedeni.');
    const vehicleListing = args.listingKind === 'vehicle'
      ? await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique()
      : null;
    const classifiedListing = args.listingKind === 'classified'
      ? await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique()
      : null;
    const listing = vehicleListing ?? classifiedListing;
    if (!listing || listing.status !== 'active') throw new Error('Şikâyet edilecek aktif ilan bulunamadı.');
    if (listing.sellerId === player._id) throw new Error('Kendi ilanınızı şikâyet edemezsiniz.');
    const existing = await ctx.db
      .query('reports')
      .withIndex('by_listing_reporter', (q) => q.eq('listingGameId', args.listingGameId).eq('reporterId', player._id))
      .unique();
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
      .withIndex('by_listing_reporter', (q) => q.eq('listingGameId', args.listingGameId).eq('reporterId', player._id))
      .unique();
    return Boolean(items);
  },
});

// Admin: açık şikâyetler (ilan bilgisiyle).
export const openReports = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player || player.role !== 'admin') return [];
    const items = await ctx.db
      .query('reports')
      .withIndex('by_status', (q) => q.eq('status', 'open'))
      .order('desc')
      .take(200);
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
