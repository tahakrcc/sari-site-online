import { MutationCtx, QueryCtx } from '../_generated/server';
import { addMetricDeltas, metricCounters } from './shardedMetrics';

export async function getSystemStats(ctx: QueryCtx | MutationCtx) {
  const baseline = await ctx.db.query('systemStats').withIndex('by_type', q => q.eq('type', 'singleton')).unique();
  const fields = ['totalScrapIncome', 'totalScrapExpenses', 'totalListingFees'] as const;
  const deltas = await Promise.all(fields.map(field => metricCounters.count(ctx, `stats:${field}`)));
  return Object.fromEntries(fields.map((field, i) => [field, (baseline?.[field] ?? 0) + deltas[i]])) as Record<typeof fields[number], number>;
}

export async function updateSystemStats(ctx: MutationCtx, updates: { scrapIncome?: number; scrapExpense?: number; listingFee?: number }) {
  await addMetricDeltas(ctx, 'stats', {
    totalScrapIncome: updates.scrapIncome, totalScrapExpenses: updates.scrapExpense, totalListingFees: updates.listingFee,
  });
}
