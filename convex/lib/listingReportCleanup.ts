import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import type { Id } from '../_generated/dataModel';
import { internalMutation } from '../_generated/server';
import type { MutationCtx } from '../_generated/server';
import { adjustSystemMetrics } from './metrics';

const PAGE_SIZE = 75;
const RECOVERY_BATCH_SIZE = 20;
const STALE_AFTER_MS = 5 * 60 * 1000;
const MAX_RECOVERY_ATTEMPTS = 5;
const processRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'listingReportCleanupJobs'> },
  { processed: number; reviewed: number; completed: boolean }
>('lib/listingReportCleanup:process');

async function schedule(ctx: MutationCtx, jobId: Id<'listingReportCleanupJobs'>) {
  await ctx.scheduler.runAfter(0, processRef, { jobId });
}

export async function enqueueListingReportCleanup(ctx: MutationCtx, listingGameId: string) {
  const existing = await ctx.db
    .query('listingReportCleanupJobs')
    .withIndex('by_listingGameId', (q) => q.eq('listingGameId', listingGameId))
    .unique();
  if (existing) {
    if (existing.status === 'queued' || existing.status === 'running' || existing.status === 'completed') {
      return existing._id;
    }
    const now = Date.now();
    await ctx.db.patch(existing._id, {
      status: 'queued',
      retryCount: 0,
      updatedAt: now,
      lastError: undefined,
    });
    await schedule(ctx, existing._id);
    return existing._id;
  }

  const now = Date.now();
  const jobId = await ctx.db.insert('listingReportCleanupJobs', {
    listingGameId,
    status: 'queued',
    processed: 0,
    reviewed: 0,
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  await schedule(ctx, jobId);
  return jobId;
}

export const process = internalMutation({
  args: { jobId: v.id('listingReportCleanupJobs') },
  returns: v.object({ processed: v.number(), reviewed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'failed') {
      return { processed: 0, reviewed: 0, completed: job?.status === 'completed' };
    }

    const page = await ctx.db
      .query('reports')
      .withIndex('by_listing', (q) => q.eq('listingGameId', job.listingGameId))
      .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
    let reviewed = 0;
    for (const report of page.page) {
      if (report.status !== 'open') continue;
      await ctx.db.patch(report._id, { status: 'reviewed' });
      reviewed += 1;
    }
    if (reviewed > 0) await adjustSystemMetrics(ctx, { openReports: -reviewed });

    const now = Date.now();
    await ctx.db.patch(job._id, {
      status: page.isDone ? 'completed' : 'running',
      cursor: page.isDone ? undefined : page.continueCursor,
      processed: job.processed + page.page.length,
      reviewed: job.reviewed + reviewed,
      updatedAt: now,
      completedAt: page.isDone ? now : undefined,
      lastError: undefined,
    });
    if (!page.isDone) await schedule(ctx, job._id);
    return { processed: page.page.length, reviewed, completed: page.isDone };
  },
});

export const recoverStale = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const cutoff = now - STALE_AFTER_MS;
    const [queued, running] = await Promise.all([
      ctx.db.query('listingReportCleanupJobs')
        .withIndex('by_status_and_updatedAt', (q) => q.eq('status', 'queued').lte('updatedAt', cutoff))
        .take(RECOVERY_BATCH_SIZE),
      ctx.db.query('listingReportCleanupJobs')
        .withIndex('by_status_and_updatedAt', (q) => q.eq('status', 'running').lte('updatedAt', cutoff))
        .take(RECOVERY_BATCH_SIZE),
    ]);
    let recovered = 0;
    for (const job of [...queued, ...running]) {
      const retryCount = job.retryCount + 1;
      if (retryCount > MAX_RECOVERY_ATTEMPTS) {
        await ctx.db.patch(job._id, {
          status: 'failed',
          retryCount,
          updatedAt: now,
          lastError: 'Şikâyet temizliği art arda tamamlanamadı.',
        });
        continue;
      }
      await ctx.db.patch(job._id, {
        status: 'queued',
        retryCount,
        updatedAt: now,
        lastError: 'Kesilen iş kayıtlı cursor konumundan yeniden başlatıldı.',
      });
      await schedule(ctx, job._id);
      recovered += 1;
    }
    return recovered;
  },
});
