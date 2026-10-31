import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { internal } from '../_generated/api';

import {
  adjustAdminSupportSummary,
  adjustPlayerSummary,
  adjustPromotionBalance,
} from '../lib/commonCounters';

const KEY = 'common-counters-v1';
const PAGE_SIZE = 100;
const phases = ['notifications', 'messages', 'offers', 'trades', 'support', 'entitlements', 'completed'] as const;
type Phase = typeof phases[number];

const resultValidator = v.object({ phase: v.string(), processed: v.number(), done: v.boolean() });

// Dedicated repair for deployments whose common-counter backfill never reached
// entitlements. Repeat each page safely; never reset balances or paid rights.
// The operator follows continueCursor until done, after explicit deployment approval.
export const repairPromotionBalances = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ continueCursor: v.string(), done: v.boolean(), repaired: v.number() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('promotionEntitlements').paginate({ cursor: args.cursor, numItems: PAGE_SIZE });
    let repaired = 0;
    for (const right of page.page) {
      if (right.balanceCounted) continue;
      if (right.status === 'available') await adjustPromotionBalance(ctx, right.playerId, 1);
      await ctx.db.patch(right._id, { balanceCounted: true });
      repaired += 1;
    }
    return { continueCursor: page.continueCursor, done: page.isDone, repaired };
  },
});

export const start = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const existing = await ctx.db.query('commonCounterBackfillJobs').withIndex('by_key', (q) => q.eq('key', KEY)).unique();
    if (existing?.phase === 'completed') return null;
    if (!existing) {
      await ctx.db.insert('commonCounterBackfillJobs', {
        key: KEY,
        phase: 'notifications',
        processed: 0,
        updatedAt: Date.now(),
      });
    }
    await ctx.scheduler.runAfter(0, internal.migrations.backfillCommonCounters.run, {});
    return null;
  },
});

export const run = internalMutation({
  args: {},
  returns: resultValidator,
  handler: async (ctx) => {
    const job = await ctx.db.query('commonCounterBackfillJobs').withIndex('by_key', (q) => q.eq('key', KEY)).unique();
    if (!job || job.phase === 'completed') return { phase: 'completed', processed: job?.processed ?? 0, done: true };
    if (job.phase === 'failed') return { phase: 'failed', processed: job.processed, done: true };
    const phase = job.phase as Exclude<Phase, 'completed'>;
    const page = await ctx.db.query(phase === 'messages' ? 'messageThreads'
      : phase === 'offers' ? 'offers'
        : phase === 'trades' ? 'tradeOffers'
          : phase === 'support' ? 'supportThreads'
            : phase === 'entitlements' ? 'promotionEntitlements'
              : 'notifications')
      .paginate({ cursor: job.cursor ?? null, numItems: PAGE_SIZE });

    for (const raw of page.page) {
      if (phase === 'notifications') {
        const row = raw as any;
        if (row.counterCounted) continue;
        if (!row.read) await adjustPlayerSummary(ctx, row.playerId, 'unreadNotifications', 1);
        await ctx.db.patch(row._id, { counterCounted: true });
      } else if (phase === 'messages') {
        const row = raw as any;
        if (row.summaryCounted) continue;
        const p1Unread = row.participant1UnreadCount ?? row.messages.filter((message: any) => message.senderId !== row.participant1Id && !message.readByIds.includes(row.participant1Id)).length;
        const p2Unread = row.participant2UnreadCount ?? row.messages.filter((message: any) => message.senderId !== row.participant2Id && !message.readByIds.includes(row.participant2Id)).length;
        if (p1Unread > 0) await adjustPlayerSummary(ctx, row.participant1Id, 'unreadMessages', 1);
        if (p2Unread > 0) await adjustPlayerSummary(ctx, row.participant2Id, 'unreadMessages', 1);
        await ctx.db.patch(row._id, { summaryCounted: true, participant1UnreadCount: p1Unread, participant2UnreadCount: p2Unread });
      } else if (phase === 'offers') {
        const row = raw as any;
        if (row.summaryCounted) continue;
        const playerId = row.paymentState === 'awaiting_buyer_funds' ? row.buyerId
          : row.paymentState === 'buyer_ready' ? row.sellerId
            : row.status === 'pending' ? row.sellerId
              : row.status === 'countered' ? row.buyerId : null;
        if (playerId) await adjustPlayerSummary(ctx, playerId, 'awaitingOffers', 1);
        await ctx.db.patch(row._id, { summaryCounted: true });
      } else if (phase === 'trades') {
        const row = raw as any;
        if (row.summaryCounted) continue;
        const playerId = row.status === 'pending' ? row.recipientId : row.status === 'countered' ? row.proposerId : null;
        if (playerId) await adjustPlayerSummary(ctx, playerId, 'awaitingTrades', 1);
        await ctx.db.patch(row._id, { summaryCounted: true });
      } else if (phase === 'support') {
        const row = raw as any;
        if (row.summaryCounted) continue;
        const adminUnread = row.unreadForAdmin ?? row.messages.filter((message: any) => message.senderRole === 'player' && !message.readByAdmin).length;
        const playerUnread = row.unreadForPlayer ?? row.messages.filter((message: any) => message.senderRole === 'admin' && !message.readByPlayer).length;
        if (adminUnread > 0) await adjustAdminSupportSummary(ctx, 1);
        if (playerUnread > 0) await adjustPlayerSummary(ctx, row.playerId, 'unreadSupportThreads', 1);
        await ctx.db.patch(row._id, { summaryCounted: true, unreadForAdmin: adminUnread, unreadForPlayer: playerUnread });
      } else {
        const row = raw as any;
        if (row.balanceCounted) continue;
        if (row.status === 'available') await adjustPromotionBalance(ctx, row.playerId, 1);
        await ctx.db.patch(row._id, { balanceCounted: true });
      }
    }

    const processed = job.processed + page.page.length;
    if (!page.isDone) {
      await ctx.db.patch(job._id, { cursor: page.continueCursor, processed, updatedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.migrations.backfillCommonCounters.run, {});
      return { phase, processed, done: false };
    }
    const nextPhase = phases[phases.indexOf(phase) + 1];
    const now = Date.now();
    await ctx.db.patch(job._id, {
      phase: nextPhase,
      cursor: undefined,
      processed,
      updatedAt: now,
      completedAt: nextPhase === 'completed' ? now : undefined,
    });
    if (nextPhase !== 'completed') await ctx.scheduler.runAfter(0, internal.migrations.backfillCommonCounters.run, {});
    return { phase: nextPhase, processed, done: nextPhase === 'completed' };
  },
});
