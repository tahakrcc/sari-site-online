import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { metricsDayKey } from './lib/metrics';
import schema from './schema';
import { modules } from './test.setup';

function playerFields(userId: Id<'users'>, username: string) {
  return {
    userId, role: 'player' as const, displayName: username, username, avatarInitials: 'PA', city: 'İstanbul',
    balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
    unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  };
}

describe('player activity', () => {
  it('counts one authenticated account once per day and month across repeated opens', async () => {
    const t = convexTest(schema, modules);
    const [first, second] = await t.run(async (ctx) => {
      const first = await ctx.db.insert('users', {});
      const second = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerFields(first, 'activity_first'));
      await ctx.db.insert('players', playerFields(second, 'activity_second'));
      return [first, second] as const;
    });

    await expect(t.mutation(api.playerActivity.recordActive, {})).rejects.toThrow();
    const firstActor = t.withIdentity({ subject: first });
    await firstActor.mutation(api.playerActivity.recordActive, {});
    await firstActor.mutation(api.playerActivity.recordActive, {});
    await t.withIdentity({ subject: second }).mutation(api.playerActivity.recordActive, {});

    await t.run(async (ctx) => {
      const dayKey = metricsDayKey(Date.now());
      const day = await ctx.db.query('playerActivityCounts')
        .withIndex('by_kind_period_shard', (q) => q.eq('kind', 'day').eq('periodKey', dayKey)).collect();
      const month = await ctx.db.query('playerActivityCounts')
        .withIndex('by_kind_period_shard', (q) => q.eq('kind', 'month').eq('periodKey', dayKey.slice(0, 7))).collect();
      expect(day.reduce((total, shard) => total + shard.count, 0)).toBe(2);
      expect(month.reduce((total, shard) => total + shard.count, 0)).toBe(2);
      expect(day.every((shard) => shard.shard >= 0 && shard.shard < 128)).toBe(true);
    });
  });

  it('spreads a burst of different players across bounded counters', async () => {
    const t = convexTest(schema, modules);
    const users = await t.run(async (ctx) => {
      const ids: Id<'users'>[] = [];
      for (let index = 0; index < 128; index += 1) {
        const userId = await ctx.db.insert('users', {});
        await ctx.db.insert('players', playerFields(userId, `activity_burst_${index}`));
        ids.push(userId);
      }
      return ids;
    });

    for (const userId of users) {
      await t.withIdentity({ subject: userId }).mutation(api.playerActivity.recordActive, {});
    }

    await t.run(async (ctx) => {
      const dayKey = metricsDayKey(Date.now());
      const rows = await ctx.db.query('playerActivityCounts')
        .withIndex('by_kind_period_shard', (q) => q.eq('kind', 'day').eq('periodKey', dayKey)).collect();
      expect(rows.reduce((total, row) => total + row.count, 0)).toBe(users.length);
      expect(new Set(rows.map((row) => row.shard)).size).toBeGreaterThan(32);
      expect(rows.length).toBeLessThanOrEqual(128);
    });
  });
});
