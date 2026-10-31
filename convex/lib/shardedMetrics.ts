import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';
import { internalMutation } from '../functions';
import type { Doc } from '../_generated/dataModel';
import { ShardedCounter } from '@convex-dev/sharded-counter';
import { components } from '../_generated/api';
import type { MutationCtx, QueryCtx } from '../_generated/server';

export const metricCounters = new ShardedCounter(components.metricCounters, { defaultShards: 32 });
export const systemMetricFields = [
  'totalPlayers', 'totalAdmins', 'totalGalleries', 'totalVehicles', 'playerOwnedVehicles',
  'activeListings', 'systemListings', 'openReports', 'moneySupply', 'transactionsTotal',
  'totalTradeVolume', 'directoryPlayerCount',
] as const;
export type SystemMetric = typeof systemMetricFields[number];
export const dailyMetricFields = [
  'transactionCount', 'transactionVolume', 'galleryCommission', 'storePurchaseCount',
  'storeCoinsGranted', 'storeRefundCount', 'newPlayerCount',
] as const;

export function zeroSystemMetrics() {
  return {
    key: 'global' as const, totalPlayers: 0, totalAdmins: 0, totalGalleries: 0,
    totalVehicles: 0, playerOwnedVehicles: 0, activeListings: 0, systemListings: 0,
    openReports: 0, moneySupply: 0, transactionsTotal: 0, totalTradeVolume: 0, updatedAt: 0,
  };
}

// The old totals become an immutable baseline on deployment. No reset or copy
// is necessary, and signed deltas can safely land on different shards.
export async function markShardedCountersStarted(ctx: MutationCtx) {
  const row = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
  if (row?.shardedCountersStartedAt !== undefined) return;
  await ctx.runMutation(makeFunctionReference<'mutation', Record<string, never>, null>('lib/shardedMetrics:ensureBaseline'), {});
}

export async function addMetricDeltas(ctx: MutationCtx, prefix: string, deltas: Partial<Record<string, number>>) {
  const entries = Object.entries(deltas).filter((entry): entry is [string, number] => entry[1] !== undefined && entry[1] !== 0);
  if (!entries.length) return;
  await markShardedCountersStarted(ctx);
  const writer = new ShardedCounter(components.metricCounters, { defaultShards: 32 });
  for (const [field, delta] of entries) await writer.add(ctx, `${prefix}:${field}`, delta);
}

export async function readSystemMetrics(ctx: QueryCtx | MutationCtx) {
  const baseline = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
  const totals: Omit<Doc<'systemMetrics'>, '_id' | '_creationTime'> & { directoryPlayerCount: number } = { ...(baseline ?? zeroSystemMetrics()), directoryPlayerCount: baseline?.directoryPlayerCount ?? 0 };
  const deltas = await Promise.all(systemMetricFields.map(field => metricCounters.count(ctx, `global:${field}`)));
  systemMetricFields.forEach((field, i) => { totals[field] = Math.max(0, totals[field] + deltas[i]); });
  return totals;
}

export async function readDailyMetrics(ctx: QueryCtx | MutationCtx, dayKey: string) {
  const baseline = await ctx.db.query('dailyMetrics').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique();
  const deltas = await Promise.all(dailyMetricFields.map(field => metricCounters.count(ctx, `day:${dayKey}:${field}`)));
  return Object.fromEntries(dailyMetricFields.map((field, i) => [field, Math.max(0, (baseline?.[field] ?? 0) + deltas[i])])) as Record<typeof dailyMetricFields[number], number>;
}

export async function assertLegacyMetricRebuildAllowed(ctx: MutationCtx) {
  const row = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
  if (row?.shardedCountersStartedAt !== undefined) {
    throw new Error('Parçalı sayaçlar etkin: eski toplamları yeniden yazmak çift sayıma yol açar. Eski backfill çalıştırılamaz.');
  }
}

export async function readMarketCategories(ctx: QueryCtx | MutationCtx) {
  const baselines = await ctx.db.query('marketCategoryCounts').withIndex('by_category').take(64);
  const rows = await Promise.all(baselines.map(async row => ({ category: row.category, count: Math.max(0, row.count + await metricCounters.count(ctx, `category:${row.category}`)) })));
  return rows.filter(row => row.count > 0);
}

export async function readSystemMetric(ctx: QueryCtx | MutationCtx, field: SystemMetric) {
  const baseline = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
  return Math.max(0, (baseline?.[field] ?? 0) + await metricCounters.count(ctx, `global:${field}`));
}

// A subtransaction serializes simultaneous first-use calls within one mutation.
export const ensureBaseline = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const row = await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique();
    if (row?.shardedCountersStartedAt !== undefined) return null;
    if (row) await ctx.db.patch(row._id, { shardedCountersStartedAt: Date.now() });
    else await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), shardedCountersStartedAt: Date.now() });
    return null;
  },
});
