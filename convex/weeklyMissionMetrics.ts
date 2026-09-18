import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';
import {
  recordWeeklyMissionTransaction,
  WEEKLY_MISSION_BACKFILL_KEY,
} from './lib/weeklyMissionMetrics';

const PAGE_SIZE = 25;
const STALE_AFTER_MS = 5 * 60 * 1_000;

export const ensureBackfill = internalMutation({
  args: {},
  returns: v.object({ status: v.union(v.literal('running'), v.literal('completed')) }),
  handler: async (ctx) => {
    const now = Date.now();
    const state = await ctx.db
      .query('weeklyMissionMetricsBackfill')
      .withIndex('by_key', (q) => q.eq('key', WEEKLY_MISSION_BACKFILL_KEY))
      .unique();
    if (state?.status === 'completed') return { status: 'completed' as const };
    if (!state) {
      await ctx.db.insert('weeklyMissionMetricsBackfill', {
        key: WEEKLY_MISSION_BACKFILL_KEY,
        status: 'running',
        processed: 0,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.weeklyMissionMetrics.processBackfill, {});
    } else if (now - state.updatedAt >= STALE_AFTER_MS) {
      await ctx.db.patch(state._id, { updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.weeklyMissionMetrics.processBackfill, {});
    }
    return { status: 'running' as const };
  },
});

export const processBackfill = internalMutation({
  args: {},
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx) => {
    const state = await ctx.db
      .query('weeklyMissionMetricsBackfill')
      .withIndex('by_key', (q) => q.eq('key', WEEKLY_MISSION_BACKFILL_KEY))
      .unique();
    if (!state || state.status === 'completed') return { processed: 0, completed: true };

    const page = await ctx.db.query('transactions').paginate({
      cursor: state.cursor ?? null,
      numItems: PAGE_SIZE,
    });
    for (const transaction of page.page) {
      await recordWeeklyMissionTransaction(ctx, transaction);
    }

    const now = Date.now();
    if (page.isDone) {
      await ctx.db.patch(state._id, {
        status: 'completed',
        cursor: undefined,
        processed: state.processed + page.page.length,
        updatedAt: now,
        completedAt: now,
      });
      return { processed: page.page.length, completed: true };
    }

    await ctx.db.patch(state._id, {
      cursor: page.continueCursor,
      processed: state.processed + page.page.length,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.weeklyMissionMetrics.processBackfill, {});
    return { processed: page.page.length, completed: false };
  },
});
