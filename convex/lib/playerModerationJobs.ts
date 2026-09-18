import { v } from 'convex/values';
import { internal } from '../_generated/api';
import type { Id } from '../_generated/dataModel';
import { internalMutation } from '../_generated/server';
import type { MutationCtx } from '../_generated/server';
import { setListingStatus } from './aggregations';

const PAGE_SIZE = 40;
const STALE_AFTER_MS = 5 * 60 * 1000;
const MAX_RECOVERY_ATTEMPTS = 5;

export type ModerationJobKind = 'ban' | 'restore';

export async function enqueuePlayerModerationJob(
  ctx: MutationCtx,
  args: {
    playerId: Id<'players'>;
    kind: ModerationJobKind;
    operationToken: string;
    bannedAt?: number;
    bannedUntil?: number;
  },
) {
  const now = Date.now();
  const jobId = await ctx.db.insert('playerModerationJobs', {
    playerId: args.playerId,
    kind: args.kind,
    operationToken: args.operationToken,
    status: 'queued',
    processed: 0,
    affected: 0,
    retryCount: 0,
    bannedAt: args.bannedAt,
    bannedUntil: args.bannedUntil,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.lib.playerModerationJobs.process, { jobId });
  return jobId;
}

export const process = internalMutation({
  args: { jobId: v.id('playerModerationJobs') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'cancelled' || job.status === 'failed') return null;

    const player = await ctx.db.get(job.playerId);
    const now = Date.now();
    if (!player || player.moderationOperationToken !== job.operationToken) {
      await ctx.db.patch(job._id, { status: 'cancelled', updatedAt: now, completedAt: now });
      return null;
    }

    // Sabit sellerId alanı üzerinden ilerlediğimiz için sayfa içinde ilanın
    // durumunu değiştirmek cursor'ı bozmaz.
    const page = await ctx.db
      .query('listings')
      .withIndex('by_seller', (q) => q.eq('sellerId', job.playerId))
      .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });

    let affected = 0;
    for (const listing of page.page) {
      if (job.kind === 'ban') {
        if (listing.status !== 'active') continue;
        await setListingStatus(ctx, listing._id, 'closed');
        await ctx.db.patch(listing._id, {
          suspendedByBanAt: job.bannedAt ?? job.createdAt,
          suspendedByBanUntil: job.bannedUntil,
        });
        // Her ilandaki teklif sayısı da sınırsız büyüyebilir. Ayrı
        // teklif işi kendi 50'lik devam zincirinde reddeder.
        await ctx.scheduler.runAfter(0, internal.offers.rejectClosedBatch, { listingGameId: listing.gameId });
        affected += 1;
        continue;
      }

      if (!listing.suspendedByBanAt) continue;
      const vehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
        .unique();
      const conflict = await ctx.db
        .query('listings')
        .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', listing.vehicleGameId).eq('status', 'active'))
        .first();
      if (listing.status === 'closed' && vehicle?.ownerId === job.playerId && !conflict) {
        await setListingStatus(ctx, listing._id, 'active');
        affected += 1;
      }
      await ctx.db.patch(listing._id, { suspendedByBanAt: undefined, suspendedByBanUntil: undefined });
    }

    const patch = {
      status: page.isDone ? 'completed' as const : 'running' as const,
      cursor: page.isDone ? undefined : page.continueCursor,
      processed: job.processed + page.page.length,
      affected: job.affected + affected,
      updatedAt: now,
      completedAt: page.isDone ? now : undefined,
      lastError: undefined,
    };
    await ctx.db.patch(job._id, patch);
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.lib.playerModerationJobs.process, { jobId: job._id });
    }
    return null;
  },
});

export const recoverStale = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - STALE_AFTER_MS;
    const [queued, running] = await Promise.all([
      ctx.db.query('playerModerationJobs')
        .withIndex('by_status_and_updatedAt', (q) => q.eq('status', 'queued').lte('updatedAt', cutoff))
        .take(20),
      ctx.db.query('playerModerationJobs')
        .withIndex('by_status_and_updatedAt', (q) => q.eq('status', 'running').lte('updatedAt', cutoff))
        .take(20),
    ]);
    let recovered = 0;
    for (const job of [...queued, ...running]) {
      const retryCount = job.retryCount + 1;
      if (retryCount > MAX_RECOVERY_ATTEMPTS) {
        await ctx.db.patch(job._id, {
          status: 'failed',
          retryCount,
          lastError: 'Zamanlanan iş art arda tamamlanamadı.',
          updatedAt: Date.now(),
        });
        continue;
      }
      await ctx.db.patch(job._id, {
        status: 'queued',
        retryCount,
        lastError: 'Zamanlanan iş kesildi; kaldığı cursor konumundan yeniden başlatıldı.',
        updatedAt: Date.now(),
      });
      await ctx.scheduler.runAfter(0, internal.lib.playerModerationJobs.process, { jobId: job._id });
      recovered += 1;
    }
    return recovered;
  },
});
