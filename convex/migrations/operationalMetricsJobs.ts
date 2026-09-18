import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import type { Doc, Id } from '../_generated/dataModel';
import { internalMutation } from '../_generated/server';
import type { MutationCtx } from '../_generated/server';
import { galleryOwnerForListing } from '../lib/metrics';

const PAGE_SIZE = 50;

const processGalleryRef = makeFunctionReference<'mutation', { jobId: Id<'galleryMetricsBackfillJobs'> }, null>(
  'migrations/operationalMetricsJobs:processGallery',
);
const processListingRef = makeFunctionReference<'mutation', { jobId: Id<'listingFavoriteBackfillJobs'> }, null>(
  'migrations/operationalMetricsJobs:processListingFavorites',
);

async function completeParentJob(ctx: MutationCtx) {
  const state = await ctx.db.query('metricsBackfillState').withIndex('by_key', (q) => q.eq('key', 'v1')).unique();
  if (!state || state.phase === 'done') return;
  const pendingJobs = Math.max(0, (state.pendingJobs ?? 0) - 1);
  await ctx.db.patch(state._id, { pendingJobs, updatedAt: Date.now() });
}

export async function enqueueGalleryMetricsJob(ctx: MutationCtx, galleryOwnerId: Id<'players'>) {
  const existing = await ctx.db
    .query('galleryMetricsBackfillJobs')
    .withIndex('by_galleryOwnerId', (q) => q.eq('galleryOwnerId', galleryOwnerId))
    .unique();
  if (existing) {
    if (existing.status !== 'completed') await ctx.scheduler.runAfter(0, processGalleryRef, { jobId: existing._id });
    return { id: existing._id, created: false, completed: existing.status === 'completed' };
  }
  const now = Date.now();
  const jobId = await ctx.db.insert('galleryMetricsBackfillJobs', {
    galleryOwnerId,
    phase: 'listings',
    activeListingCount: 0,
    inspectionSharedActiveListingCount: 0,
    acceptedDealCount: 0,
    rejectedDealCount: 0,
    cancelledDealCount: 0,
    expiredDealCount: 0,
    totalSalesCount: 0,
    totalRevenue: 0,
    totalCommission: 0,
    status: 'queued',
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, processGalleryRef, { jobId });
  return { id: jobId, created: true, completed: false };
}

export async function enqueueListingFavoriteJob(ctx: MutationCtx, listingGameId: string) {
  const existing = await ctx.db
    .query('listingFavoriteBackfillJobs')
    .withIndex('by_listingGameId', (q) => q.eq('listingGameId', listingGameId))
    .unique();
  if (existing) {
    if (existing.status !== 'completed') await ctx.scheduler.runAfter(0, processListingRef, { jobId: existing._id });
    return { id: existing._id, created: false, completed: existing.status === 'completed' };
  }
  const jobId = await ctx.db.insert('listingFavoriteBackfillJobs', {
    listingGameId,
    favoriteCount: 0,
    status: 'queued',
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, processListingRef, { jobId });
  return { id: jobId, created: true, completed: false };
}

export const processGallery = internalMutation({
  args: { jobId: v.id('galleryMetricsBackfillJobs') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed') return null;
    const now = Date.now();

    if (job.phase === 'listings') {
      const page = await ctx.db.query('listings')
        .withIndex('by_status', (q) => q.eq('status', 'active'))
        .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
      const owned = page.page.filter((listing) => galleryOwnerForListing(listing) === job.galleryOwnerId);
      await ctx.db.patch(job._id, {
        phase: page.isDone ? 'deals' : 'listings',
        cursor: page.isDone ? undefined : page.continueCursor,
        activeListingCount: job.activeListingCount + owned.length,
        inspectionSharedActiveListingCount: job.inspectionSharedActiveListingCount
          + owned.filter((listing) => listing.inspectionShared).length,
        status: 'running',
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, processGalleryRef, { jobId: job._id });
      return null;
    }

    if (job.phase === 'deals') {
      const page = await ctx.db.query('galleryDeals')
        .withIndex('by_gallery', (q) => q.eq('galleryOwnerId', job.galleryOwnerId))
        .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(job._id, {
        phase: page.isDone ? 'transactions' : 'deals',
        cursor: page.isDone ? undefined : page.continueCursor,
        acceptedDealCount: job.acceptedDealCount + page.page.filter((deal) => deal.status === 'accepted').length,
        rejectedDealCount: job.rejectedDealCount + page.page.filter((deal) => deal.status === 'rejected').length,
        cancelledDealCount: job.cancelledDealCount + page.page.filter((deal) => deal.status === 'cancelled').length,
        expiredDealCount: job.expiredDealCount + page.page.filter((deal) => deal.status === 'expired').length,
        status: 'running',
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, processGalleryRef, { jobId: job._id });
      return null;
    }

    if (job.phase === 'transactions') {
      const page = await ctx.db.query('transactions')
        .withIndex('by_gallery', (q) => q.eq('galleryId', job.galleryOwnerId))
        .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
      const totalSalesCount = job.totalSalesCount + page.page.length;
      const totalRevenue = job.totalRevenue + page.page.reduce((sum, transaction) => sum + transaction.price, 0);
      const totalCommission = job.totalCommission
        + page.page.reduce((sum, transaction) => sum + (transaction.commission ?? 0), 0);
      const pageLastSaleAt = page.page.length
        ? Math.max(...page.page.map((transaction) => transaction.completedAt))
        : undefined;
      const lastSaleAt = Math.max(job.lastSaleAt ?? 0, pageLastSaleAt ?? 0) || undefined;
      if (!page.isDone) {
        await ctx.db.patch(job._id, {
          cursor: page.continueCursor,
          totalSalesCount,
          totalRevenue,
          totalCommission,
          lastSaleAt,
          status: 'running',
          updatedAt: now,
        });
        await ctx.scheduler.runAfter(0, processGalleryRef, { jobId: job._id });
        return null;
      }

      const values: Omit<Doc<'galleryStats'>, '_id' | '_creationTime' | 'galleryOwnerId'> = {
        activeListingCount: job.activeListingCount,
        inspectionSharedActiveListingCount: job.inspectionSharedActiveListingCount,
        acceptedDealCount: job.acceptedDealCount,
        rejectedDealCount: job.rejectedDealCount,
        cancelledDealCount: job.cancelledDealCount,
        expiredDealCount: job.expiredDealCount,
        totalSalesCount,
        totalRevenue,
        totalCommission,
        lastSaleAt,
        updatedAt: now,
        backfilledAt: now,
      };
      const existing = await ctx.db.query('galleryStats')
        .withIndex('by_galleryOwnerId', (q) => q.eq('galleryOwnerId', job.galleryOwnerId))
        .unique();
      if (existing) await ctx.db.patch(existing._id, values);
      else await ctx.db.insert('galleryStats', { galleryOwnerId: job.galleryOwnerId, ...values });
      await ctx.db.patch(job._id, {
        phase: 'done', cursor: undefined, totalSalesCount, totalRevenue, totalCommission, lastSaleAt,
        status: 'completed', updatedAt: now, completedAt: now,
      });
      await completeParentJob(ctx);
    }
    return null;
  },
});

export const processListingFavorites = internalMutation({
  args: { jobId: v.id('listingFavoriteBackfillJobs') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed') return null;
    const page = await ctx.db.query('favorites')
      .withIndex('by_listing', (q) => q.eq('listingGameId', job.listingGameId))
      .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
    const favoriteCount = job.favoriteCount + page.page.length;
    const now = Date.now();
    if (!page.isDone) {
      await ctx.db.patch(job._id, {
        cursor: page.continueCursor, favoriteCount, status: 'running', updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, processListingRef, { jobId: job._id });
      return null;
    }
    const existing = await ctx.db.query('listingStats')
      .withIndex('by_listing', (q) => q.eq('listingGameId', job.listingGameId))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { favoriteCount });
    else if (favoriteCount > 0) {
      await ctx.db.insert('listingStats', {
        listingGameId: job.listingGameId,
        viewCount: 0,
        favoriteCount,
        lastViewedAt: 0,
      });
    }
    await ctx.db.patch(job._id, {
      cursor: undefined, favoriteCount, status: 'completed', updatedAt: now, completedAt: now,
    });
    await completeParentJob(ctx);
    return null;
  },
});
