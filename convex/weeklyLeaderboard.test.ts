/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';

import { internal } from './_generated/api';
import schema from './schema';
import { istanbulWeekWindow } from './lib/weeklyLeaderboard';
import {
  weeklyLeaderboardPoints,
  weeklyLeaderboardRewardForRank,
} from '../shared/weeklyLeaderboard';

const modules = import.meta.glob('./**/*.*s');

async function insertPlayer(t: ReturnType<typeof convexTest>, index: number) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `weekly-${index}@example.com` }));
  return await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: `Oyuncu ${index}`,
    username: `weekly_player_${index}`,
    avatarInitials: `O${index}`,
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 1_000_000_000,
    level: 100,
    levelTitle: 'Efsane Galerici',
    reputationRating: 5,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'legend',
    unlockedProfileFrames: ['standard', 'silver', 'gold', 'platinum', 'legend'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
  }));
}

describe('weekly leaderboard', () => {
  it('starts a new week at Monday 00:00 Europe/Istanbul', () => {
    const before = istanbulWeekWindow(Date.parse('2026-08-23T20:59:59.999Z'));
    const after = istanbulWeekWindow(Date.parse('2026-08-23T21:00:00.000Z'));
    expect(before.end).toBe(after.start);
    expect(new Date(after.start).toISOString()).toBe('2026-08-23T21:00:00.000Z');
    expect(after.weekKey).toBe(before.weekKey + 1);
  });

  it('combines only sales, profit, volume and XP into the general score', () => {
    expect(weeklyLeaderboardPoints({ xp: 10 })).toBe(1);
    expect(weeklyLeaderboardPoints({
      sales: 1,
      profit: 500_000,
      volume: 2_000_000,
      xp: 500,
    })).toBe(185);
    expect(weeklyLeaderboardPoints({ sales: 0, profit: 0, volume: 0, xp: 0 })).toBe(0);
  });

  it('keeps every reward boundary inclusive', () => {
    expect(weeklyLeaderboardRewardForRank(1)).toMatchObject({ cash: 500_000, xp: 1_000, badgeId: 'weekly-leader-gold' });
    expect(weeklyLeaderboardRewardForRank(3)).toMatchObject({ cash: 250_000, xp: 600, badgeId: 'weekly-leader-bronze' });
    expect(weeklyLeaderboardRewardForRank(10)).toMatchObject({ cash: 150_000, xp: 400 });
    expect(weeklyLeaderboardRewardForRank(25)).toMatchObject({ cash: 100_000, xp: 250 });
    expect(weeklyLeaderboardRewardForRank(50)).toMatchObject({ cash: 60_000, xp: 150 });
    expect(weeklyLeaderboardRewardForRank(100)).toMatchObject({ cash: 40_000, xp: 100 });
    expect(weeklyLeaderboardRewardForRank(101)).toMatchObject({ cash: 25_000, xp: 50 });
    expect(weeklyLeaderboardRewardForRank(50_000)).toMatchObject({ cash: 25_000, xp: 50 });
  });

  it('recomputes legacy weekly scores with the single general-score formula', async () => {
    const t = convexTest(schema, modules);
    const weekKey = 2_949;
    const playerId = await insertPlayer(t, 90);
    const statId = await t.run((ctx) => ctx.db.insert('weeklyLeaderboardStats', {
      weekKey,
      playerId,
      points: 50,
      profit: 200_000,
      volume: 1_000_000,
      sales: 1,
      xp: 120,
      missionCompletions: 1,
      trades: 2,
      tieBreaker: -1,
      updatedAt: Date.now(),
    }));

    await expect(
      t.mutation(internal.weeklyLeaderboard.recomputeWeekScores, { weekKey }),
    ).resolves.toEqual({ processed: 1, completed: true });
    expect((await t.run((ctx) => ctx.db.get(statId)))?.points).toBe(127);
  });

  it('calculates rewards for 10,000 ranked players without gaps', () => {
    const rewards = Array.from({ length: 10_000 }, (_, index) => weeklyLeaderboardRewardForRank(index + 1));
    expect(rewards.every(Boolean)).toBe(true);
    expect(rewards[9_999]).toMatchObject({ cash: 25_000, xp: 50 });
    expect(rewards.reduce((sum, reward) => sum + (reward?.cash ?? 0), 0)).toBe(254_650_000);
  });

  it('pays a finalized week exactly once and grants temporary top-three badges', async () => {
    const t = convexTest(schema, modules);
    const weekKey = 2_950;
    const players = await Promise.all([1, 2, 3, 4].map((index) => insertPlayer(t, index)));
    await t.run(async (ctx) => {
      await ctx.db.insert('weeklyLeaderboardRuns', { weekKey, status: 'running', processedCount: 0, startedAt: Date.now() });
      for (const [index, playerId] of players.entries()) {
        await ctx.db.insert('weeklyLeaderboardStats', {
          weekKey,
          playerId,
          points: 400 - index * 100,
          profit: 0,
          volume: 0,
          sales: 0,
          xp: 0,
          missionCompletions: 0,
          trades: 1,
          tieBreaker: -index,
          updatedAt: Date.now(),
        });
      }
    });

    const first = await t.mutation(internal.weeklyLeaderboard.finalizeBatch, { weekKey, nextRank: 1 });
    const duplicate = await t.mutation(internal.weeklyLeaderboard.finalizeBatch, { weekKey, nextRank: 1 });
    expect(first).toEqual({ processed: 4, completed: true });
    expect(duplicate).toEqual({ processed: 0, completed: true });

    await t.run(async (ctx) => {
      const rewards = await ctx.db.query('weeklyLeaderboardRewards')
        .withIndex('by_weekKey_and_rank', (q) => q.eq('weekKey', weekKey))
        .collect();
      expect(rewards).toHaveLength(4);
      expect((await ctx.db.get(players[0]))?.balance).toBe(1_500_000);
      expect((await ctx.db.get(players[1]))?.balance).toBe(1_350_000);
      expect((await ctx.db.get(players[2]))?.balance).toBe(1_250_000);
      expect((await ctx.db.get(players[3]))?.balance).toBe(1_150_000);
      expect((await ctx.db.get(players[0]))?.temporaryBadgeId).toBe('weekly-leader-gold');
      expect((await ctx.db.get(players[1]))?.temporaryBadgeId).toBe('weekly-leader-silver');
      expect((await ctx.db.get(players[2]))?.temporaryBadgeId).toBe('weekly-leader-bronze');
      expect((await ctx.db.get(players[3]))?.temporaryBadgeId).toBeUndefined();
      expect(await ctx.db.query('notifications').collect()).toHaveLength(4);
    });
  });

  it('continues payouts in bounded batches', async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const weekKey = 2_951;
      for (let index = 1; index <= 55; index += 1) {
        const playerId = await insertPlayer(t, 100 + index);
        await t.run((ctx) => ctx.db.insert('weeklyLeaderboardStats', {
          weekKey,
          playerId,
          points: 1_000 - index,
          profit: 0,
          volume: 0,
          sales: 0,
          xp: 0,
          missionCompletions: 0,
          trades: 1,
          tieBreaker: -index,
          updatedAt: Date.now(),
        }));
      }
      await t.run((ctx) => ctx.db.insert('weeklyLeaderboardRuns', { weekKey, status: 'running', processedCount: 0, startedAt: Date.now() }));
      const first = await t.mutation(internal.weeklyLeaderboard.finalizeBatch, { weekKey, nextRank: 1 });
      expect(first).toEqual({ processed: 50, completed: false });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await t.run(async (ctx) => {
        expect(await ctx.db.query('weeklyLeaderboardRewards').withIndex('by_weekKey_and_rank', (q) => q.eq('weekKey', weekKey)).collect()).toHaveLength(55);
        expect((await ctx.db.query('weeklyLeaderboardRuns').withIndex('by_weekKey', (q) => q.eq('weekKey', weekKey)).unique())?.status).toBe('completed');
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
