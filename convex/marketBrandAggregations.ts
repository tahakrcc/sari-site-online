import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import type { MutationCtx } from './_generated/server';
import { query } from './_generated/server';
import { internalMutation } from './functions';
import { requireAdmin } from './lib/admin';
import { zeroSystemMetrics } from './lib/shardedMetrics';

const PAGE_SIZE = 25;

const processBackfillRef = makeFunctionReference<'mutation', {}, null>(
  'marketBrandAggregations:processBackfill',
);

async function addBrandContribution(ctx: MutationCtx, brand: string, count: number) {
  if (count <= 0) return;
  const existing = await ctx.db.query('marketBrandAggregations').withIndex('by_brand', q => q.eq('brand', brand)).unique();
  if (existing) await ctx.db.patch(existing._id, { count: existing.count + count, updatedAt: Date.now() });
  else await ctx.db.insert('marketBrandAggregations', { brand, count, updatedAt: Date.now() });
}

export const startBackfill = internalMutation({
  args: {},
  returns: v.object({ started: v.boolean() }),
  handler: async ctx => {
    const existing = await ctx.db.query('marketBrandAggregationBackfills').withIndex('by_key', q => q.eq('key', 'v1')).unique();
    const now = Date.now();
    if (existing?.status === 'running') return { started: false };
    if (existing) await ctx.db.patch(existing._id, { status: 'running', phase: 'source', cursor: undefined, processed: 0, updatedAt: now, completedAt: undefined });
    else await ctx.db.insert('marketBrandAggregationBackfills', { key: 'v1', status: 'running', phase: 'source', processed: 0, updatedAt: now });
    await ctx.scheduler.runAfter(0, processBackfillRef, {});
    return { started: true };
  },
});

export const processBackfill = internalMutation({
  args: {},
  returns: v.null(),
  handler: async ctx => {
    const state = await ctx.db.query('marketBrandAggregationBackfills').withIndex('by_key', q => q.eq('key', 'v1')).unique();
    if (!state || state.status !== 'running') return null;
    const now = Date.now();
    const page = await ctx.db.query('marketAggregations').withIndex('by_brand_model').paginate({
      numItems: PAGE_SIZE,
      cursor: state.cursor ?? null,
    });
    for (const row of page.page) {
      if (row.brandAggregateReady) continue;
      await addBrandContribution(ctx, row.brand, Math.max(0, row.count));
      await ctx.db.patch(row._id, { brandAggregateReady: true });
    }
    if (!page.isDone) {
      await ctx.db.patch(state._id, {
        cursor: page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, processBackfillRef, {});
      return null;
    }
    const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
    if (metrics) await ctx.db.patch(metrics._id, { marketBrandAggregationsReadyAt: now });
    else await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), marketBrandAggregationsReadyAt: now });
    await ctx.db.patch(state._id, { status: 'completed', cursor: undefined, updatedAt: now, completedAt: now });
    return null;
  },
});

export const status = query({
  args: {},
  returns: v.union(v.null(), v.object({ status: v.string(), phase: v.string(), processed: v.number(), completedAt: v.union(v.number(), v.null()) })),
  handler: async ctx => {
    await requireAdmin(ctx);
    const state = await ctx.db.query('marketBrandAggregationBackfills').withIndex('by_key', q => q.eq('key', 'v1')).unique();
    return state ? { status: state.status, phase: state.phase, processed: state.processed, completedAt: state.completedAt ?? null } : null;
  },
});
