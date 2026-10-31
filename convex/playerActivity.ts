import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { requireAdmin } from './lib/admin';
import { requirePlayer } from './lib/players';
import { metricsDayKey } from './lib/metrics';

type PeriodKind = 'day' | 'month';
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_SHARDS = 128;

function shardForPlayer(playerId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < playerId.length; index += 1) {
    hash = Math.imul(hash ^ playerId.charCodeAt(index), 16777619);
  }
  return (hash >>> 0) % ACTIVITY_SHARDS;
}

function periods(now: number): { kind: PeriodKind; key: string; expiresAt: number }[] {
  const day = metricsDayKey(now);
  return [
    { kind: 'day', key: day, expiresAt: now + 45 * DAY_MS },
    { kind: 'month', key: day.slice(0, 7), expiresAt: now + 400 * DAY_MS },
  ];
}

// Kimlik sunucuda çözülür. Aynı hesabın birden çok cihazı aynı gün/ay tek kez sayılır.
export const recordActive = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const now = Date.now();
    const shard = shardForPlayer(player._id);
    for (const period of periods(now)) {
      const marker = await ctx.db.query('playerActivityMarkers')
        .withIndex('by_player_kind_period', (q) => q.eq('playerId', player._id).eq('kind', period.kind).eq('periodKey', period.key))
        .unique();
      if (marker) continue;
      await ctx.db.insert('playerActivityMarkers', {
        playerId: player._id, kind: period.kind, periodKey: period.key, expiresAt: period.expiresAt,
      });
      const counter = await ctx.db.query('playerActivityCounts')
        .withIndex('by_kind_period_shard', (q) => q.eq('kind', period.kind).eq('periodKey', period.key).eq('shard', shard))
        .unique();
      if (counter) await ctx.db.patch(counter._id, { count: counter.count + 1 });
      else await ctx.db.insert('playerActivityCounts', {
        kind: period.kind, periodKey: period.key, shard, count: 1, expiresAt: period.expiresAt,
      });
    }
    return null;
  },
});

export const overview = query({
  args: { refreshKey: v.optional(v.number()) },
  returns: v.union(v.null(), v.object({ daily: v.number(), monthly: v.number(), dayKey: v.string(), monthKey: v.string() })),
  handler: async (ctx) => {
    try { await requireAdmin(ctx); } catch { return null; }
    const dayKey = metricsDayKey(Date.now());
    const monthKey = dayKey.slice(0, 7);
    const [dailyShards, monthlyShards] = await Promise.all([
      ctx.db.query('playerActivityCounts').withIndex('by_kind_period_shard', (q) => q.eq('kind', 'day').eq('periodKey', dayKey)).take(ACTIVITY_SHARDS),
      ctx.db.query('playerActivityCounts').withIndex('by_kind_period_shard', (q) => q.eq('kind', 'month').eq('periodKey', monthKey)).take(ACTIVITY_SHARDS),
    ]);
    return {
      daily: dailyShards.reduce((total, shard) => total + shard.count, 0),
      monthly: monthlyShards.reduce((total, shard) => total + shard.count, 0),
      dayKey, monthKey,
    };
  },
});

export const cleanupExpired = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const [markers, counters] = await Promise.all([
      ctx.db.query('playerActivityMarkers').withIndex('by_expiresAt', (q) => q.lt('expiresAt', now)).take(100),
      ctx.db.query('playerActivityCounts').withIndex('by_expiresAt', (q) => q.lt('expiresAt', now)).take(100),
    ]);
    for (const row of markers) await ctx.db.delete(row._id);
    for (const row of counters) await ctx.db.delete(row._id);
    if (markers.length === 100 || counters.length === 100) {
      await ctx.scheduler.runAfter(0, internal.playerActivity.cleanupExpired, {});
    }
    return markers.length + counters.length;
  },
});
