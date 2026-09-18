/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { insertTransactionWithMetrics } from './lib/metrics';
import { calendarWeekWindow } from './lib/calendar';
import schema from './schema';
import { modules } from './test.setup';

const playerFields = (userId: Id<'users'>) => ({
  userId,
  role: 'player' as const,
  displayName: 'Görev Oyuncusu',
  username: 'weekly_metric_player',
  avatarInitials: 'GO',
  city: 'İstanbul',
  balance: 1_000_000,
  xp: 0,
  level: 1,
  levelTitle: 'Yeni',
  reputationRating: 0,
  reputationReviewCount: 0,
  purchaseCount: 0,
  saleCount: 0,
  successfulSaleCount: 0,
  totalTradeVolume: 0,
  totalProfit: 0,
  followerCount: 0,
  followingPlayerIds: [],
  achievements: [],
  profileFrame: 'standard',
  unlockedProfileFrames: ['standard'],
  showcaseVehicleIds: [],
  createdAt: Date.now(),
});

describe('haftalık görev sayaçları', () => {
  it('200 üzeri eski işlemi cursor backfill ile eksiksiz ve tekrar güvenli sayar', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const week = calendarWeekWindow(now);
    const { userId, playerId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'weekly-metrics@example.com' });
      const playerId = await ctx.db.insert('players', playerFields(userId));
      return { userId, playerId };
    });

    for (let offset = 0; offset < 501; offset += 100) {
      const count = Math.min(100, 501 - offset);
      await t.run(async (ctx) => {
        for (let index = 0; index < count; index += 1) {
          const ordinal = offset + index;
          await ctx.db.insert('transactions', {
            listingGameId: `weekly-listing-${ordinal}`,
            vehicleGameId: `weekly-vehicle-${ordinal}`,
            buyerType: 'system',
            buyerId: 'system-market',
            buyerName: 'Sistem',
            sellerType: 'player',
            sellerId: playerId,
            sellerName: 'Görev Oyuncusu',
            price: 10_000 + ordinal,
            source: 'listing',
            completedAt: week.start + 60_000 + ordinal,
          });
        }
      });
    }

    await t.mutation(internal.weeklyMissionMetrics.ensureBackfill, {});
    const interrupted = await t.mutation(internal.weeklyMissionMetrics.processBackfill, {});
    expect(interrupted).toEqual({ processed: 25, completed: false });
    await t.run(async (ctx) => {
      const state = await ctx.db.query('weeklyMissionMetricsBackfill')
        .withIndex('by_key', (q) => q.eq('key', 'transactions_v1'))
        .unique();
      if (!state) throw new Error('Haftalık backfill durumu oluşmadı.');
      expect(state.processed).toBe(25);
      expect(state.cursor).toBeTypeOf('string');
      await ctx.db.patch(state._id, { updatedAt: Date.now() - 10 * 60 * 1_000 });
    });
    await t.mutation(internal.weeklyMissionMetrics.ensureBackfill, {});
    await t.finishAllScheduledFunctions(() => undefined);
    await t.mutation(internal.weeklyMissionMetrics.ensureBackfill, {});
    await t.finishAllScheduledFunctions(() => undefined);

    const status = await t.withIdentity({ subject: userId }).query(api.weeklyMissions.status, { refreshKey: 1 });
    const sellMission = status?.missions.find((mission) => mission.metric === 'sell');
    const tradeMission = status?.missions.find((mission) => mission.metric === 'trade');
    const expectedVolume = Array.from({ length: 501 }, (_, index) => 10_000 + index)
      .reduce((sum, price) => sum + price, 0);

    expect(status?.syncing).toBe(false);
    expect(sellMission?.rawProgress).toBe(501);
    expect(tradeMission?.rawProgress).toBe(501);
    await t.run(async (ctx) => {
      const metrics = await ctx.db.query('weeklyPlayerMetrics')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', playerId))
        .unique();
      const events = await ctx.db.query('weeklyMissionVehicleEvents')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', playerId))
        .take(1_100);
      expect(metrics).toMatchObject({ sellCount: 501, tradeCount: 501, volume: expectedVolume });
      expect(events.filter((event) => event.metric === 'sell')).toHaveLength(501);
    });
  }, 60_000);

  it('yeni işlemi sayaçla aynı transaction içinde yazar ve aynı aracı iki kez saymaz', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const week = calendarWeekWindow(now);
    const playerId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'weekly-live@example.com' });
      return await ctx.db.insert('players', playerFields(userId));
    });

    await t.run(async (ctx) => {
      const transaction = {
        listingGameId: 'weekly-live-listing',
        vehicleGameId: 'weekly-live-vehicle',
        buyerType: 'system' as const,
        buyerId: 'system-market',
        buyerName: 'Sistem',
        sellerType: 'player' as const,
        sellerId: playerId,
        sellerName: 'Görev Oyuncusu',
        price: 250_000,
        source: 'listing' as const,
        completedAt: now,
      };
      await insertTransactionWithMetrics(ctx, transaction);
      await insertTransactionWithMetrics(ctx, { ...transaction, listingGameId: 'weekly-live-listing-duplicate' });
    });

    await t.run(async (ctx) => {
      const metrics = await ctx.db.query('weeklyPlayerMetrics')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', playerId))
        .unique();
      expect(metrics).toMatchObject({ sellCount: 1, tradeCount: 1, volume: 250_000 });
    });
  });
});
