import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { internal } from '../_generated/api';
import type { Id } from '../_generated/dataModel';

import type { MutationCtx } from '../_generated/server';
import { setListingStatus } from './aggregations';
import { patchOfferWithSummary, patchTradeWithSummary } from './commonCounters';
import { playerCanTrade } from './players';

const PAGE_SIZE = 40;
const STALE_AFTER_MS = 5 * 60 * 1000;
const MAX_RECOVERY_ATTEMPTS = 5;

export type ModerationJobKind = 'ban' | 'restore' | 'delete';
type Phase = 'sellerListings' | 'consignedListings' | 'buyerOffers' | 'sellerOffers' | 'proposerTrades' | 'recipientTrades';
const BAN_PHASES: Phase[] = ['sellerListings', 'consignedListings', 'buyerOffers', 'sellerOffers', 'proposerTrades', 'recipientTrades'];
const RESTORE_PHASES: Phase[] = ['sellerListings', 'consignedListings'];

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
    if (!player || player.moderationOperationToken !== job.operationToken
      || (job.kind === 'delete' && !player.deletionRequestedAt)) {
      await ctx.db.patch(job._id, { status: 'cancelled', updatedAt: now, completedAt: now });
      return null;
    }
    const phases = job.kind === 'restore' ? RESTORE_PHASES : BAN_PHASES;
    const phase: Phase = job.phase ?? 'sellerListings';
    let processed = 0;
    let affected = 0;
    let hasMore = false;
    let cursor: string | undefined;

    if (phase === 'sellerListings' || phase === 'consignedListings') {
      // Cursor indexes contain only immutable participant ids. Changing status
      // in this page cannot shift an unvisited listing out of the scan.
      const page = phase === 'sellerListings'
        ? await ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', job.playerId))
          .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE })
        : await ctx.db.query('listings').withIndex('by_consignor', (q) => q.eq('consignedById', job.playerId))
          .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });
      processed = page.page.length;
      hasMore = !page.isDone;
      cursor = page.isDone ? undefined : page.continueCursor;
      for (const listing of page.page) {
        if (job.kind !== 'restore') {
          if (listing.status !== 'active') continue;
          await setListingStatus(ctx, listing._id, 'closed');
          if (job.kind === 'ban') await ctx.db.patch(listing._id, {
            suspendedByBanAt: job.bannedAt ?? job.createdAt,
            suspendedByBanUntil: job.bannedUntil,
          });
          // Each listing's arbitrarily large inbox has its own bounded chain.
          await ctx.scheduler.runAfter(0, internal.offers.rejectClosedBatch, { listingGameId: listing.gameId });
          affected += 1;
          continue;
        }
        if (!listing.suspendedByBanAt || listing.sellerType !== 'player') continue;
        const ownerId = listing.consignedById ?? (listing.sellerId as Id<'players'>);
        const [seller, owner, vehicle, conflict] = await Promise.all([
          ctx.db.get(listing.sellerId as Id<'players'>),
          ctx.db.get(ownerId),
          ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId)).unique(),
          ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', listing.vehicleGameId).eq('status', 'active')).first(),
        ]);
        // When gallery and real consignor are separately suspended, the
        // first unban must retain the marker for the second unban's job.
        if (!seller || !owner || !playerCanTrade(seller, now) || !playerCanTrade(owner, now)) continue;
        if (listing.status === 'closed' && vehicle?.ownerId === ownerId && !conflict) {
          await setListingStatus(ctx, listing._id, 'active');
          affected += 1;
        }
        await ctx.db.patch(listing._id, { suspendedByBanAt: undefined, suspendedByBanUntil: undefined });
      }
    } else if (phase === 'buyerOffers' || phase === 'sellerOffers') {
      const pending = phase === 'buyerOffers'
        ? await ctx.db.query('offers').withIndex('by_buyer_status_updatedAt', (q) => q.eq('buyerId', job.playerId).eq('status', 'pending')).take(PAGE_SIZE / 2)
        : await ctx.db.query('offers').withIndex('by_seller_status_updatedAt', (q) => q.eq('sellerId', job.playerId).eq('status', 'pending')).take(PAGE_SIZE / 2);
      const countered = phase === 'buyerOffers'
        ? await ctx.db.query('offers').withIndex('by_buyer_status_updatedAt', (q) => q.eq('buyerId', job.playerId).eq('status', 'countered')).take(PAGE_SIZE / 2)
        : await ctx.db.query('offers').withIndex('by_seller_status_updatedAt', (q) => q.eq('sellerId', job.playerId).eq('status', 'countered')).take(PAGE_SIZE / 2);
      processed = pending.length + countered.length;
      affected = processed;
      hasMore = pending.length === PAGE_SIZE / 2 || countered.length === PAGE_SIZE / 2;
      for (const offer of [...pending, ...countered]) {
        await patchOfferWithSummary(ctx, offer, { status: 'rejected', paymentState: undefined, updatedAt: now });
      }
    } else {
      const pending = phase === 'proposerTrades'
        ? await ctx.db.query('tradeOffers').withIndex('by_proposer_status', (q) => q.eq('proposerId', job.playerId).eq('status', 'pending')).take(PAGE_SIZE / 2)
        : await ctx.db.query('tradeOffers').withIndex('by_recipient_status', (q) => q.eq('recipientId', job.playerId).eq('status', 'pending')).take(PAGE_SIZE / 2);
      const countered = phase === 'proposerTrades'
        ? await ctx.db.query('tradeOffers').withIndex('by_proposer_status', (q) => q.eq('proposerId', job.playerId).eq('status', 'countered')).take(PAGE_SIZE / 2)
        : await ctx.db.query('tradeOffers').withIndex('by_recipient_status', (q) => q.eq('recipientId', job.playerId).eq('status', 'countered')).take(PAGE_SIZE / 2);
      processed = pending.length + countered.length;
      affected = processed;
      hasMore = pending.length === PAGE_SIZE / 2 || countered.length === PAGE_SIZE / 2;
      for (const trade of [...pending, ...countered]) {
        await patchTradeWithSummary(ctx, trade, { status: 'rejected', updatedAt: now });
      }
    }

    const nextIndex = phases.indexOf(phase) + 1;
    const nextPhase = hasMore ? phase : phases[nextIndex];
    const completed = !nextPhase;
    await ctx.db.patch(job._id, {
      status: completed ? 'completed' : 'running',
      phase: nextPhase,
      cursor: hasMore ? cursor : undefined,
      processed: job.processed + processed,
      affected: job.affected + affected,
      updatedAt: now,
      completedAt: completed ? now : undefined,
      lastError: undefined,
    });
    if (!completed) await ctx.scheduler.runAfter(0, internal.lib.playerModerationJobs.process, { jobId: job._id });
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
