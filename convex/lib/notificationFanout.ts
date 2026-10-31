import { internalMutation } from '../functions';
import { internal } from '../_generated/api';
import { Id } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';
import { v } from 'convex/values';
import { notify } from './notify';

const PAGE_SIZE = 50;
const RECOVERY_BATCH_SIZE = 20;
const STALE_AFTER_MS = 2 * 60 * 1000;
const MAX_RECOVERY_ATTEMPTS = 5;

type GalleryPayload = {
  title: string;
  message: string;
  listingGameId?: string;
  vehicleGameId?: string;
};

async function schedule(ctx: MutationCtx, jobId: Id<'notificationFanoutJobs'>) {
  await ctx.scheduler.runAfter(0, internal.lib.notificationFanout.process, { jobId });
}

export async function enqueuePriceDropFanout(
  ctx: MutationCtx,
  args: {
    listingGameId: string;
    vehicleGameId?: string;
    sellerId: Id<'players'>;
    listingTitle: string;
    oldPrice: number;
    newPrice: number;
    galleryOwnerId?: Id<'players'>;
    galleryTitle?: string;
    galleryMessage?: string;
  },
) {
  const now = Date.now();
  const jobId = await ctx.db.insert('notificationFanoutJobs', {
    kind: 'price_drop',
    phase: 'alerts',
    status: 'queued',
    listingGameId: args.listingGameId,
    vehicleGameId: args.vehicleGameId,
    sellerId: args.sellerId,
    galleryOwnerId: args.galleryOwnerId,
    listingTitle: args.listingTitle,
    notificationTitle: args.galleryTitle,
    message: args.galleryMessage,
    oldPrice: args.oldPrice,
    newPrice: args.newPrice,
    eventAt: now,
    processed: 0,
    notified: 0,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  await schedule(ctx, jobId);
  return jobId;
}

export async function enqueueListingClosedFanout(
  ctx: MutationCtx,
  args: { listingGameId: string; vehicleGameId?: string },
) {
  const now = Date.now();
  const jobId = await ctx.db.insert('notificationFanoutJobs', {
    kind: 'listing_closed',
    phase: 'favorites',
    status: 'queued',
    listingGameId: args.listingGameId,
    vehicleGameId: args.vehicleGameId,
    eventAt: now,
    processed: 0,
    notified: 0,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  await schedule(ctx, jobId);
  return jobId;
}

export async function enqueueGalleryFollowerFanout(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
  payload: GalleryPayload,
) {
  const now = Date.now();
  const jobId = await ctx.db.insert('notificationFanoutJobs', {
    kind: 'gallery_followers',
    phase: 'followers',
    status: 'queued',
    galleryOwnerId,
    listingGameId: payload.listingGameId,
    vehicleGameId: payload.vehicleGameId,
    notificationTitle: payload.title,
    message: payload.message,
    eventAt: now,
    processed: 0,
    notified: 0,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  await schedule(ctx, jobId);
  return jobId;
}

export const process = internalMutation({
  args: { jobId: v.id('notificationFanoutJobs') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'failed') return null;

    const cursor = job.cursor ?? null;
    const listingGameId = job.listingGameId;
    let processed = 0;
    let notified = 0;
    let isDone = true;
    let continueCursor = '';

    if (job.phase === 'alerts') {
      if (!listingGameId || job.newPrice === undefined || !job.listingTitle) {
        throw new Error(`Geçersiz fiyat bildirimi işi: ${job._id}`);
      }
      // `active` alanını değiştirirken cursor kaymaması için, active'i
      // içermeyen sabit ilan indeksinde ilerleriz.
      const page = await ctx.db
        .query('priceAlerts')
        .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
        .paginate({ cursor, numItems: PAGE_SIZE });
      for (const alert of page.page) {
        if (!alert.active || alert.targetPrice < job.newPrice || alert.createdAt > job.eventAt) continue;
        await ctx.db.patch(alert._id, {
          active: false,
          triggeredAt: job.eventAt,
          triggeredByFanoutJobId: job._id,
        });
        await notify(ctx, {
          playerId: alert.playerId,
          listingGameId,
          vehicleGameId: job.vehicleGameId,
          type: 'price_drop',
          title: 'Fiyat alarmı tetiklendi',
          message: `${job.listingTitle} ${new Intl.NumberFormat('tr-TR').format(job.newPrice)} ₺ fiyatına düştü.`,
          data: { url: `/listing/${listingGameId}` },
          now: job.eventAt,
        });
        notified += 1;
      }
      processed = page.page.length;
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else if (job.phase === 'favorites') {
      if (!listingGameId) throw new Error(`Geçersiz favori bildirimi işi: ${job._id}`);
      const page = await ctx.db
        .query('favorites')
        .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
        .paginate({ cursor, numItems: PAGE_SIZE });
      for (const favorite of page.page) {
        if (job.kind === 'price_drop') {
          if (favorite.playerId === job.sellerId || job.oldPrice === undefined || job.newPrice === undefined) continue;
          const alert = await ctx.db
            .query('priceAlerts')
            .withIndex('by_player_listing', (q) =>
              q.eq('playerId', favorite.playerId).eq('listingGameId', listingGameId),
            )
            .unique();
          if (alert?.triggeredByFanoutJobId === job._id) continue;
          await notify(ctx, {
            playerId: favorite.playerId,
            listingGameId,
            vehicleGameId: job.vehicleGameId,
            type: 'price_drop',
            title: 'Favori araç ucuzladı',
            message: `${favorite.title}: ${new Intl.NumberFormat('tr-TR').format(job.oldPrice)} ₺ → ${new Intl.NumberFormat('tr-TR').format(job.newPrice)} ₺`,
            data: { url: `/listing/${listingGameId}` },
            now: job.eventAt,
          });
        } else {
          await notify(ctx, {
            playerId: favorite.playerId,
            listingGameId,
            vehicleGameId: job.vehicleGameId,
            type: 'favorite_sold',
            title: 'Favori ilan kapandı',
            message: `${favorite.title} artık satışta değil.`,
            now: job.eventAt,
          });
        }
        notified += 1;
      }
      processed = page.page.length;
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    } else {
      if (!job.galleryOwnerId || !job.notificationTitle || !job.message) {
        throw new Error(`Geçersiz galeri bildirimi işi: ${job._id}`);
      }
      const page = await ctx.db
        .query('playerFollows')
        .withIndex('by_followed', (q) => q.eq('followedId', job.galleryOwnerId!))
        .paginate({ cursor, numItems: PAGE_SIZE });
      for (const follow of page.page) {
        const follower = await ctx.db.get(follow.followerId);
        if (!follower) continue;
        const recent = await ctx.db
          .query('notifications')
          .withIndex('by_player', (q) => q.eq('playerId', follower._id))
          .order('desc')
          .take(20);
        if (recent.some((notification) =>
          notification.type === 'gallery_update' && notification.createdAt > job.eventAt - 60 * 60 * 1000
        )) continue;
        await notify(ctx, {
          playerId: follower._id,
          listingGameId: job.listingGameId,
          vehicleGameId: job.vehicleGameId,
          type: 'gallery_update',
          title: job.notificationTitle,
          message: job.message,
          now: job.eventAt,
        });
        notified += 1;
      }
      processed = page.page.length;
      isDone = page.isDone;
      continueCursor = page.continueCursor;
    }

    const totals = {
      processed: job.processed + processed,
      notified: job.notified + notified,
      retryCount: 0,
      updatedAt: Date.now(),
    };
    if (!isDone) {
      await ctx.db.patch(job._id, { ...totals, status: 'running', cursor: continueCursor });
      await schedule(ctx, job._id);
      return null;
    }

    if (job.kind === 'price_drop' && job.phase === 'alerts') {
      await ctx.db.patch(job._id, { ...totals, status: 'running', phase: 'favorites', cursor: undefined });
      await schedule(ctx, job._id);
      return null;
    }
    if (job.kind === 'price_drop' && job.phase === 'favorites' && job.galleryOwnerId) {
      await ctx.db.patch(job._id, { ...totals, status: 'running', phase: 'followers', cursor: undefined });
      await schedule(ctx, job._id);
      return null;
    }

    await ctx.db.patch(job._id, {
      ...totals,
      status: 'completed',
      cursor: undefined,
      completedAt: Date.now(),
    });
    return null;
  },
});

// Scheduled mutation beklenmedik bir hata verirse transaction tamamen geri
// alınır; cursor ve bildirimler yarım commit olmaz. Bu tarayıcı, scheduler
// zinciri kaybolmuş veya hata nedeniyle durmuş işleri yeniden başlatır.
// Aynı işi eşzamanlı bulan tarayıcılar OCC ile tekrar çalışır; worker da
// cursor'u transaction ile ilerlettiği için mükerrer bildirim oluşmaz.
export const recoverStale = internalMutation({
  args: {},
  returns: v.object({ recovered: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const staleBefore = now - STALE_AFTER_MS;
    const candidates = [];
    for (const status of ['queued', 'running'] as const) {
      const remaining = RECOVERY_BATCH_SIZE - candidates.length;
      if (remaining <= 0) break;
      const rows = await ctx.db
        .query('notificationFanoutJobs')
        .withIndex('by_status_and_updatedAt', (q) =>
          q.eq('status', status).lt('updatedAt', staleBefore),
        )
        .order('asc')
        .take(remaining);
      candidates.push(...rows);
    }

    let recovered = 0;
    let failed = 0;
    for (const job of candidates) {
      if (job.retryCount >= MAX_RECOVERY_ATTEMPTS) {
        await ctx.db.patch(job._id, {
          status: 'failed',
          failedAt: now,
          updatedAt: now,
          lastError: 'Otomatik kurtarma denemeleri tükendi.',
        });
        failed += 1;
        continue;
      }
      await ctx.db.patch(job._id, {
        status: 'running',
        retryCount: job.retryCount + 1,
        updatedAt: now,
        lastError: undefined,
      });
      await schedule(ctx, job._id);
      recovered += 1;
    }
    return { recovered, failed };
  },
});
