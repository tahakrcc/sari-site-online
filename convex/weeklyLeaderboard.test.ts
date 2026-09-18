/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';

import { internal } from './_generated/api';
import schema from './schema';
import { istanbulWeekWindow } from './lib/weeklyLeaderboard';
import {
  weeklyLeaderboardPoints,
  weeklyLeaderboardRewardForRank,
  weeklyLeagueMovement,
  nextWeeklyLeague,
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

  it('scores sales, purchases, profit and volume without XP inflation', () => {
    expect(weeklyLeaderboardPoints({})).toBe(0);
    expect(weeklyLeaderboardPoints({
      sales: 1,
      buys: 1,
      profit: 500_000,
      volume: 2_000_000,
    })).toBe(175);
    expect(weeklyLeaderboardPoints({ sales: 99, buys: 99, profit: 99_000_000, volume: 99_000_000 })).toBe(14_260);
  });

  it('uses league-specific rewards and stops rewards after rank 10', () => {
    expect(weeklyLeaderboardRewardForRank(1, 'bronze')).toMatchObject({ cash: 100_000, xp: 150 });
    expect(weeklyLeaderboardRewardForRank(1, 'legend')).toMatchObject({ cash: 800_000, xp: 1_000 });
    expect(weeklyLeaderboardRewardForRank(10, 'gold')).toMatchObject({ cash: 50_000, xp: 70 });
    expect(weeklyLeaderboardRewardForRank(11, 'legend')).toBeNull();
  });

  it('promotes and demotes within 30-player league groups', () => {
    expect(weeklyLeagueMovement(1, 8)).toBe('promote');
    expect(weeklyLeagueMovement(2, 8)).toBe('stay');
    expect(weeklyLeagueMovement(5, 30)).toBe('promote');
    expect(weeklyLeagueMovement(25, 30)).toBe('stay');
    expect(weeklyLeagueMovement(26, 30)).toBe('demote');
    expect(nextWeeklyLeague('bronze', 'demote')).toBe('bronze');
    expect(nextWeeklyLeague('gold', 'promote')).toBe('platinum');
    expect(nextWeeklyLeague('legend', 'promote')).toBe('legend');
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
    const migrated = await t.run((ctx) => ctx.db.get(statId));
    expect(migrated?.points).toBe(115);
    expect(migrated?.league).toBe('bronze');
    expect(migrated?.group).toBe(1);
  });

  it('migrates legacy rows before starting finalization', async () => {
    const t = convexTest(schema, modules);
    const now = Date.parse('2026-08-30T21:00:00.000Z');
    const weekKey = istanbulWeekWindow(now - 7 * 24 * 60 * 60 * 1_000).weekKey;
    const playerId = await insertPlayer(t, 91);
    const statId = await t.run((ctx) => ctx.db.insert('weeklyLeaderboardStats', {
      weekKey,
      playerId,
      points: 1,
      profit: 200_000,
      volume: 1_000_000,
      sales: 1,
      xp: 0,
      missionCompletions: 0,
      trades: 1,
      tieBreaker: -1,
      updatedAt: Date.now(),
    }));

    await expect(t.mutation(internal.weeklyLeaderboard.beginFinalization, { now }))
      .resolves.toEqual({ started: true, weekKey });
    await t.run(async (ctx) => {
      const stat = await ctx.db.get(statId);
      expect(stat?.league).toBe('bronze');
      expect(stat?.group).toBe(1);
      expect(await ctx.db.query('weeklyLeaderboardGroups').collect()).toHaveLength(1);
      expect((await ctx.db.query('weeklyLeaderboardRuns').collect())[0]?.status).toBe('running');
    });
  });

  it('pays a finalized week exactly once and grants temporary top-three badges', async () => {
    const t = convexTest(schema, modules);
    const weekKey = 2_950;
    const players = await Promise.all([1, 2, 3, 4].map((index) => insertPlayer(t, index)));
    await t.run(async (ctx) => {
      await ctx.db.insert('weeklyLeaderboardRuns', { weekKey, status: 'running', processedCount: 0, startedAt: Date.now() });
      await ctx.db.insert('weeklyLeaderboardGroups', { weekKey, league: 'bronze', group: 1, memberCount: 4, createdAt: Date.now() });
      for (const [index, playerId] of players.entries()) {
        await ctx.db.insert('weeklyLeaderboardStats', {
          weekKey,
          playerId,
          points: 400 - index * 100,
          profit: 0,
          volume: 0,
          sales: 0,
          buys: 0,
          xp: 0,
          missionCompletions: 0,
          trades: 1,
          tieBreaker: -index,
          league: 'bronze',
          group: 1,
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
      expect((await ctx.db.get(players[0]))?.balance).toBe(1_100_000);
      expect((await ctx.db.get(players[1]))?.balance).toBe(1_060_000);
      expect((await ctx.db.get(players[2]))?.balance).toBe(1_035_000);
      expect((await ctx.db.get(players[3]))?.balance).toBe(1_025_000);
      expect((await ctx.db.get(players[0]))?.temporaryBadgeId).toBe('weekly-leader-gold');
      expect((await ctx.db.get(players[1]))?.temporaryBadgeId).toBe('weekly-leader-silver');
      expect((await ctx.db.get(players[2]))?.temporaryBadgeId).toBe('weekly-leader-bronze');
      expect((await ctx.db.get(players[3]))?.temporaryBadgeId).toBeUndefined();
      expect((await ctx.db.get(players[0]))?.leaderboardLeague).toBe('silver');
      expect((await ctx.db.get(players[1]))?.leaderboardLeague).toBe('bronze');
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
          buys: 0,
          xp: 0,
          missionCompletions: 0,
          trades: 1,
          tieBreaker: -index,
          league: 'bronze',
          group: index <= 30 ? 1 : 2,
          updatedAt: Date.now(),
        }));
      }
      await t.run(async (ctx) => {
        await ctx.db.insert('weeklyLeaderboardGroups', { weekKey, league: 'bronze', group: 1, memberCount: 30, createdAt: Date.now() });
        await ctx.db.insert('weeklyLeaderboardGroups', { weekKey, league: 'bronze', group: 2, memberCount: 25, createdAt: Date.now() });
        await ctx.db.insert('weeklyLeaderboardRuns', { weekKey, status: 'running', processedCount: 0, startedAt: Date.now() });
      });
      const first = await t.mutation(internal.weeklyLeaderboard.finalizeBatch, { weekKey, nextRank: 1 });
      expect(first).toEqual({ processed: 30, completed: false });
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
