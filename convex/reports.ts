import { mutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { requireAdmin } from './lib/admin';
import { checkRateLimit } from './lib/rateLimit';
import { adjustSystemMetrics } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';

export const REPORT_REASONS = [
  'Yanıltıcı bilgi / sahte ilan',
  'Yanlış kategori veya konum',
  'Uygunsuz içerik',
  'Fiyat gerçekçi değil',
  'Dolandırıcılık şüphesi',
  'Diğer',
];
const CONTENT_REPORT_REASONS = ['Uygunsuz ad veya açıklama', 'Taklit / yanıltıcı profil', 'Taciz veya kötüye kullanım', 'Dolandırıcılık şüphesi', 'Diğer'];

const reportStatusValidator = v.union(v.literal('open'), v.literal('reviewed'));
const resolutionActionValidator = v.union(v.literal('removed'), v.literal('warning'), v.literal('no_action'));
const clientReportValidator = v.object({
  id: v.string(),
  kind: v.union(v.literal('listing'), v.literal('profile'), v.literal('gallery')),
  title: v.string(),
  route: v.string(),
  reason: v.string(),
  note: v.optional(v.string()),
  status: reportStatusValidator,
  resolutionAction: v.optional(resolutionActionValidator),
  resolutionNote: v.optional(v.string()),
  resolvedByName: v.optional(v.string()),
  resolvedAt: v.optional(v.number()),
  createdAt: v.number(),
});

const openReportValidator = v.object({
  id: v.string(),
  kind: v.union(v.literal('listing'), v.literal('profile'), v.literal('gallery')),
  route: v.string(),
  listingGameId: v.optional(v.string()),
  reason: v.string(),
  note: v.optional(v.string()),
  createdAt: v.number(),
  title: v.string(),
  listingActive: v.boolean(),
});

// Bir ilanı şikâyet eder (oyuncu başına ilan başına bir kez).
export const submit = mutation({
  args: {
    listingGameId: v.string(),
    reason: v.string(),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'submitReport', 10, 60_000);
    if (!REPORT_REASONS.includes(args.reason)) throw new Error('Geçersiz şikâyet nedeni.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('Şikâyet edilecek aktif ilan bulunamadı.');
    if (listing.sellerId === player._id) throw new Error('Kendi ilanınızı şikâyet edemezsiniz.');
    const existing = await ctx.db
      .query('reports')
      .withIndex('by_listing_reporter', (q) => q.eq('listingGameId', args.listingGameId).eq('reporterId', player._id))
      .unique();
    if (existing) throw new Error('Bu ilanı zaten şikâyet ettiniz.');
    await ctx.db.insert('reports', {
      listingGameId: args.listingGameId,
      reporterId: player._id,
      reason: args.reason,
      note: args.note?.trim().slice(0, 300) || undefined,
      status: 'open',
      createdAt: Date.now(),
    });
    await adjustSystemMetrics(ctx, { openReports: 1 });
    return null;
  },
});

// Girişli oyuncunun bu ilanı şikâyet edip etmediği.
export const didReport = query({
  args: { listingGameId: v.string() },
  returns: v.boolean(),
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

export const submitContent = mutation({
  args: {
    targetType: v.union(v.literal('profile'), v.literal('gallery')),
    targetPlayerId: v.id('players'),
    reason: v.string(),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'submitContentReport', 10, 60_000);
    if (args.targetPlayerId === player._id) throw new Error('Kendi içeriğinizi şikâyet edemezsiniz.');
    if (!CONTENT_REPORT_REASONS.includes(args.reason)) throw new Error('Geçersiz şikâyet nedeni.');
    const target = await ctx.db.get(args.targetPlayerId);
    if (!target || (args.targetType === 'gallery' && !target.gallery)) throw new Error('Şikâyet edilecek içerik bulunamadı.');
    const existing = await ctx.db.query('contentReports').withIndex('by_target_reporter', (q) =>
      q.eq('targetType', args.targetType).eq('targetPlayerId', args.targetPlayerId).eq('reporterId', player._id),
    ).unique();
    if (existing) throw new Error('Bu içeriği zaten şikâyet ettiniz.');
    await ctx.db.insert('contentReports', {
      targetType: args.targetType,
      targetPlayerId: target._id,
      targetLabel: args.targetType === 'gallery' ? target.gallery!.name : `${target.displayName} (@${target.username})`,
      reporterId: player._id,
      reason: args.reason,
      note: args.note?.trim().slice(0, 300) || undefined,
      status: 'open',
      createdAt: Date.now(),
    });
    return null;
  },
});

export const didReportContent = query({
  args: { targetType: v.union(v.literal('profile'), v.literal('gallery')), targetPlayerId: v.id('players') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    return Boolean(await ctx.db.query('contentReports').withIndex('by_target_reporter', (q) =>
      q.eq('targetType', args.targetType).eq('targetPlayerId', args.targetPlayerId).eq('reporterId', player._id),
    ).unique());
  },
});

// Admin: açık şikâyetler (ilan bilgisiyle).
export const openListingReportsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(openReportValidator),
  handler: async (ctx, args) => {
    try {
      await requireAdmin(ctx);
    } catch {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db
      .query('reports')
      .withIndex('by_status', (q) => q.eq('status', 'open'))
      .order('desc')
      .paginate(args.paginationOpts);
    const enriched = await Promise.all(
      result.page
        .map(async (r) => {
          let listingTitle = r.listingGameId;
          let listingActive = false;
          const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', r.listingGameId)).unique();
          if (l) { listingTitle = l.title ?? `${l.brand} ${l.model} ${l.trim}`; listingActive = l.status === 'active'; }
          return { id: r._id, kind: 'listing' as const, route: `/listing/${r.listingGameId}`, listingGameId: r.listingGameId, reason: r.reason, note: r.note, createdAt: r.createdAt, title: listingTitle, listingActive };
        }),
    );
    return { ...result, page: enriched };
  },
});

export const openContentReportsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(openReportValidator),
  handler: async (ctx, args) => {
    try { await requireAdmin(ctx); } catch {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db.query('contentReports')
      .withIndex('by_status', (q) => q.eq('status', 'open'))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((report) => ({
      id: report._id,
      kind: report.targetType,
      route: report.targetType === 'gallery' ? `/gallery/${report.targetPlayerId}` : `/player/${report.targetPlayerId}`,
      reason: report.reason,
      note: report.note,
      createdAt: report.createdAt,
      title: report.targetLabel,
      listingActive: false,
    })) };
  },
});

// 1.0.2 mobil admin ekranının birleşik, bounded şikâyet listesi.
export const openReports = query({
  args: {},
  returns: v.array(openReportValidator),
  handler: async (ctx) => {
    try { await requireAdmin(ctx); } catch { return []; }
    const [listingReports, contentReports] = await Promise.all([
      ctx.db.query('reports').withIndex('by_status', (q) => q.eq('status', 'open')).order('desc').take(200),
      ctx.db.query('contentReports').withIndex('by_status', (q) => q.eq('status', 'open')).order('desc').take(200),
    ]);
    const listings = await Promise.all(listingReports.map(async (report) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', report.listingGameId)).unique();
      return {
        id: report._id,
        kind: 'listing' as const,
        route: `/listing/${report.listingGameId}`,
        listingGameId: report.listingGameId,
        reason: report.reason,
        note: report.note,
        createdAt: report.createdAt,
        title: listing ? listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}` : report.listingGameId,
        listingActive: listing?.status === 'active',
      };
    }));
    const content = contentReports.map((report) => ({
      id: report._id,
      kind: report.targetType,
      route: report.targetType === 'gallery' ? `/gallery/${report.targetPlayerId}` : `/player/${report.targetPlayerId}`,
      reason: report.reason,
      note: report.note,
      createdAt: report.createdAt,
      title: report.targetLabel,
      listingActive: false,
    }));
    return [...listings, ...content].sort((left, right) => right.createdAt - left.createdAt).slice(0, 200);
  },
});

const RESOLUTION_ACTIONS = ['removed', 'warning', 'no_action'] as const;
const actionLabel = (action: (typeof RESOLUTION_ACTIONS)[number]) =>
  action === 'removed' ? 'İçerik kaldırıldı' : action === 'warning' ? 'Uyarı verildi' : 'İşlem yapılmadı';

// Admin: şikâyeti sonuçlandırır. Alınan aksiyon + açıklama kaydedilir ve
// şikâyetçiye bildirim gönderilir (bildirime tıklayınca /my-reports açılır).
export const markListingReviewed = mutation({
  args: {
    reportId: v.id('reports'),
    action: v.optional(v.union(v.literal('removed'), v.literal('warning'), v.literal('no_action'))),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requireAdmin(ctx);
    const report = await ctx.db.get(args.reportId);
    if (!report) throw new Error('Şikâyet bulunamadı.');
    const action = args.action ?? 'no_action';
    const note = args.note?.trim().slice(0, 400) || undefined;
    const now = Date.now();
    await ctx.db.patch(args.reportId, {
      status: 'reviewed',
      resolutionAction: action,
      resolutionNote: note,
      resolvedByName: player.displayName,
      resolvedAt: now,
    });
    if (report.status === 'open') await adjustSystemMetrics(ctx, { openReports: -1 });
    await insertNotification(ctx, {
      playerId: report.reporterId,
      type: 'report_resolved',
      title: `Şikâyetin sonuçlandı · ${actionLabel(action)}`,
      message: note ? `İlan şikâyetin: ${note}` : 'İlan şikâyetin incelendi.',
      read: false,
      createdAt: now,
    });
    return null;
  },
});

export const markContentReviewed = mutation({
  args: {
    reportId: v.id('contentReports'),
    action: v.optional(v.union(v.literal('removed'), v.literal('warning'), v.literal('no_action'))),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requireAdmin(ctx);
    const report = await ctx.db.get(args.reportId);
    if (!report) throw new Error('Şikâyet bulunamadı.');
    const action = args.action ?? 'no_action';
    const note = args.note?.trim().slice(0, 400) || undefined;
    const now = Date.now();
    await ctx.db.patch(args.reportId, {
      status: 'reviewed', resolutionAction: action, resolutionNote: note,
      resolvedByName: player.displayName, resolvedAt: now,
    });
    const subject = report.targetType === 'gallery' ? 'Galeri şikâyetin' : 'Profil şikâyetin';
    await insertNotification(ctx, {
      playerId: report.reporterId,
      type: 'report_resolved',
      title: `Şikâyetin sonuçlandı · ${actionLabel(action)}`,
      message: note ? `${subject}: ${note}` : `${subject} incelendi.`,
      read: false,
      createdAt: now,
    });
    return null;
  },
});

export const myListingReportsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientReportValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('reports').withIndex('by_reporter_createdAt', (q) => q.eq('reporterId', player._id)).order('desc').paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (r) => {
        let title = r.listingGameId;
        const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', r.listingGameId)).unique();
        if (l) title = l.title ?? `${l.brand} ${l.model} ${l.trim}`;
        return {
          id: r._id as string,
          kind: 'listing' as const,
          title,
          route: `/listing/${r.listingGameId}`,
          reason: r.reason,
          note: r.note,
          status: r.status,
          resolutionAction: r.resolutionAction,
          resolutionNote: r.resolutionNote,
          resolvedByName: r.resolvedByName,
          resolvedAt: r.resolvedAt,
          createdAt: r.createdAt,
        };
      }),
    );
    return { ...result, page };
  },
});

export const myContentReportsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientReportValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('contentReports').withIndex('by_reporter_createdAt', (q) => q.eq('reporterId', player._id)).order('desc').paginate(args.paginationOpts);
    return { ...result, page: result.page.map((r) => ({
      id: r._id as string,
      kind: r.targetType,
      title: r.targetLabel,
      route: r.targetType === 'gallery' ? `/gallery/${r.targetPlayerId}` : `/player/${r.targetPlayerId}`,
      reason: r.reason,
      note: r.note,
      status: r.status,
      resolutionAction: r.resolutionAction,
      resolutionNote: r.resolutionNote,
      resolvedByName: r.resolvedByName,
      resolvedAt: r.resolvedAt,
      createdAt: r.createdAt,
    })) };
  },
});
