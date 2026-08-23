import { v } from 'convex/values';
import { internalMutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer } from './lib/players';
import { blockedPlayerIds } from './lib/blocks';
import { isSystemUsername } from './lib/systemAccounts';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { istanbulWeekWindow } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';
import {
  WEEKLY_LEADERBOARD_BADGE_DURATION_MS,
  WEEKLY_LEADERBOARD_REWARDS,
  weeklyLeaderboardPoints,
  weeklyLeaderboardRewardForRank,
} from '../shared/weeklyLeaderboard';

const DAY = 24 * 60 * 60 * 1_000;
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

const nullableNumber = v.union(v.number(), v.null());
const nullableString = v.union(v.string(), v.null());
const nullableReward = v.union(v.object({ cash: v.number(), xp: v.number() }), v.null());

export const leaderboard = query({
  args: {},
  returns: v.object({
    weekKey: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
    entries: v.array(v.object({
      rank: v.number(),
      id: v.id('players'),
      displayName: v.string(),
      username: v.string(),
      avatarStyle: v.string(),
      profileFrame: v.string(),
      equippedBadgeId: v.optional(v.string()),
      city: v.string(),
      level: v.number(),
      galleryName: v.optional(v.string()),
      points: v.number(),
      profit: v.number(),
      volume: v.number(),
      sales: v.number(),
      xp: v.number(),
      isMe: v.boolean(),
    })),
    myRank: nullableNumber,
    myRankLabel: nullableString,
    myStats: v.union(v.object({
      points: v.number(),
      profit: v.number(),
      volume: v.number(),
      sales: v.number(),
      xp: v.number(),
    }), v.null()),
    estimatedReward: nullableReward,
    nextRewardTier: v.union(v.object({
      targetRank: v.number(),
      pointsNeeded: v.number(),
      cash: v.number(),
      xp: v.number(),
    }), v.null()),
    previousWinners: v.array(v.object({
      rank: v.number(),
      playerId: v.id('players'),
      displayName: v.string(),
      badgeId: v.optional(v.string()),
      points: v.number(),
    })),
    history: v.array(v.object({
      weekKey: v.number(),
      rank: v.number(),
      points: v.number(),
      cash: v.number(),
      xp: v.number(),
      badgeId: v.optional(v.string()),
      createdAt: v.number(),
    })),
  }),
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id) : new Set<string>();
    const week = istanbulWeekWindow(Date.now());
    const stats = await ctx.db.query('weeklyLeaderboardStats')
      .withIndex('by_weekKey_and_points_and_tieBreaker', (q) => q.eq('weekKey', week.weekKey).gt('points', 0))
      .order('desc')
      .take(100);
    const hydrated = await Promise.all(stats.map(async (stat) => ({ stat, player: await ctx.db.get(stat.playerId) })));
    const visible = hydrated.map((item, index) => ({ ...item, actualRank: index + 1 })).filter(({ player }) => (
      player
      && player.role === 'player'
      && !isSystemUsername(player.username)
      && !blockedIds.has(player._id)
    ));
    const entries = visible.map(({ stat, player, actualRank }) => ({
      rank: actualRank,
      id: player!._id,
      displayName: player!.displayName,
      username: player!.username,
      avatarStyle: player!.avatarStyle ?? 'driver',
      profileFrame: player!.profileFrame,
      equippedBadgeId: player!.equippedBadgeId,
      city: player!.city,
      level: player!.level,
      galleryName: player!.gallery?.name,
      points: stat.points,
      profit: stat.profit,
      volume: stat.volume,
      sales: stat.sales,
      xp: stat.xp,
      isMe: me ? player!._id === me._id : false,
    }));

    const myStats = me
      ? await ctx.db.query('weeklyLeaderboardStats')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', me._id))
        .unique()
      : null;
    const pointsTop = stats;
    const pointsIndex = me ? pointsTop.findIndex((stat) => stat.playerId === me._id) : -1;
    const myRank = pointsIndex >= 0 ? pointsIndex + 1 : null;
    const estimatedReward = myStats && myStats.points > 0
      ? weeklyLeaderboardRewardForRank(myRank ?? 101)
      : null;
    const rewardIndex = estimatedReward
      ? WEEKLY_LEADERBOARD_REWARDS.findIndex((reward) => reward.minRank === estimatedReward.minRank)
      : -1;
    const betterReward = rewardIndex > 0 ? WEEKLY_LEADERBOARD_REWARDS[rewardIndex - 1] : null;
    const betterTargetRank = betterReward?.maxRank ?? betterReward?.minRank;
    const targetStat = betterTargetRank ? pointsTop[betterTargetRank - 1] : null;
    const nextRewardTier = myStats && betterReward && targetStat ? {
      targetRank: betterTargetRank!,
      pointsNeeded: Math.max(1, targetStat.points - myStats.points + 1),
      cash: betterReward.cash,
      xp: betterReward.xp,
    } : null;

    const previousTop = await ctx.db.query('weeklyLeaderboardRewards')
      .withIndex('by_weekKey_and_rank', (q) => q.eq('weekKey', week.weekKey - 1))
      .take(3);
    const previousWinners = await Promise.all(previousTop.map(async (reward) => {
      const player = await ctx.db.get(reward.playerId);
      return player ? {
        rank: reward.rank,
        playerId: player._id,
        displayName: player.displayName,
        badgeId: reward.badgeId,
        points: reward.points,
      } : null;
    }));
    const history = me
      ? await ctx.db.query('weeklyLeaderboardRewards')
        .withIndex('by_playerId_and_weekKey', (q) => q.eq('playerId', me._id))
        .order('desc')
        .take(8)
      : [];

    return {
      weekKey: week.weekKey,
      startsAt: week.start,
      endsAt: week.end,
      entries,
      myRank,
      myRankLabel: myStats?.points ? (myRank ? `#${myRank}` : '100+') : null,
      myStats: myStats ? {
        points: myStats.points,
        profit: myStats.profit,
        volume: myStats.volume,
        sales: myStats.sales,
        xp: myStats.xp,
      } : null,
      estimatedReward: estimatedReward ? { cash: estimatedReward.cash, xp: estimatedReward.xp } : null,
      nextRewardTier,
      previousWinners: previousWinners.filter((winner) => winner !== null),
      history: history.map((reward) => ({
        weekKey: reward.weekKey,
        rank: reward.rank,
        points: reward.points,
        cash: reward.cash,
        xp: reward.xp,
        badgeId: reward.badgeId,
        createdAt: reward.createdAt,
      })),
    };
  },
});

// Pazartesi İstanbul 00.00 cron'u önceki haftayı bir kez kilitler ve küçük
// transaction'lara böler. Run kaydı aynı haftanın ikinci kez başlamasını engeller.
export const beginFinalization = internalMutation({
  args: { now: v.optional(v.number()) },
  returns: v.object({ started: v.boolean(), weekKey: v.number() }),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const previous = istanbulWeekWindow(now - 7 * DAY);
    const existing = await ctx.db.query('weeklyLeaderboardRuns')
      .withIndex('by_weekKey', (q) => q.eq('weekKey', previous.weekKey))
      .unique();
    if (existing) return { started: false, weekKey: previous.weekKey };
    await ctx.db.insert('weeklyLeaderboardRuns', {
      weekKey: previous.weekKey,
      status: 'running',
      processedCount: 0,
      startedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.finalizeBatch, {
      weekKey: previous.weekKey,
      nextRank: 1,
    });
    return { started: true, weekKey: previous.weekKey };
  },
});

export const finalizeBatch = internalMutation({
  args: { weekKey: v.number(), nextRank: v.number(), cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const run = await ctx.db.query('weeklyLeaderboardRuns')
      .withIndex('by_weekKey', (q) => q.eq('weekKey', args.weekKey))
      .unique();
    if (!run || run.status === 'completed') return { processed: 0, completed: true };

    const page = await ctx.db.query('weeklyLeaderboardStats')
      .withIndex('by_weekKey_and_points_and_tieBreaker', (q) => q.eq('weekKey', args.weekKey).gt('points', 0))
      .order('desc')
      .paginate({ cursor: args.cursor ?? null, numItems: 50 });
    const now = Date.now();
    let paid = 0;
    for (const [index, stat] of page.page.entries()) {
      const rank = args.nextRank + index;
      const existingReward = await ctx.db.query('weeklyLeaderboardRewards')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', args.weekKey).eq('playerId', stat.playerId))
        .unique();
      if (existingReward) continue;
      const player = await ctx.db.get(stat.playerId);
      if (!player || player.role !== 'player' || isSystemUsername(player.username)) continue;
      const reward = weeklyLeaderboardRewardForRank(rank);
      if (!reward) continue;
      const xpPatch = await applyXpAndPatch(
        ctx,
        player,
        [{ reason: 'achievement', label: `Haftalık liderlik: ${rank}. sıra`, amount: reward.xp }],
        (xp) => ({
          balance: player.balance + reward.cash + levelUpBonus(player.level, xp.level),
          ...(reward.badgeId ? {
            temporaryBadgeId: reward.badgeId,
            temporaryBadgeExpiresAt: now + WEEKLY_LEADERBOARD_BADGE_DURATION_MS,
            equippedBadgeId: reward.badgeId,
          } : {}),
        }),
      );
      const levelBonus = levelUpBonus(player.level, xpPatch.level);
      await ctx.db.insert('weeklyLeaderboardRewards', {
        weekKey: args.weekKey,
        playerId: player._id,
        rank,
        points: stat.points,
        cash: reward.cash,
        xp: reward.xp,
        badgeId: reward.badgeId,
        createdAt: now,
      });
      await ctx.db.insert('notifications', {
        playerId: player._id,
        type: 'weekly_leaderboard_reward',
        title: `Haftalık liderlik: ${rank}. sıra`,
        message: `Haftayı ${rank}. sırada tamamladın. ${fmt(reward.cash)} ₺ ve ${fmt(reward.xp)} XP hesabına eklendi.${reward.badgeId ? ' 7 günlük özel rozetin otomatik takıldı.' : ''}`,
        read: false,
        createdAt: now,
      });
      await notifyLevelUp(ctx, player._id, xpPatch.level, levelBonus, now);
      paid += 1;
    }

    const processedCount = args.nextRank - 1 + page.page.length;
    await ctx.db.patch(run._id, { processedCount });
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.finalizeBatch, {
        weekKey: args.weekKey,
        nextRank: args.nextRank + page.page.length,
        cursor: page.continueCursor,
      });
      return { processed: paid, completed: false };
    }
    await ctx.db.patch(run._id, { status: 'completed', processedCount, completedAt: now });
    return { processed: paid, completed: true };
  },
});

export const cleanupExpiredBadges = internalMutation({
  args: {},
  returns: v.object({ cleaned: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query('players')
      .withIndex('by_temporaryBadgeExpiresAt', (q) => q.lt('temporaryBadgeExpiresAt', now))
      .take(100);
    for (const player of expired) {
      await ctx.db.patch(player._id, {
        temporaryBadgeId: undefined,
        temporaryBadgeExpiresAt: undefined,
        equippedBadgeId: player.equippedBadgeId === player.temporaryBadgeId ? undefined : player.equippedBadgeId,
      });
    }
    if (expired.length === 100) await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.cleanupExpiredBadges, {});
    return { cleaned: expired.length };
  },
});

// Puan formülü değiştiğinde açık haftayı güvenli, küçük partiler halinde yeniden
// hesaplamak için bakım mutation'ı. Ödül dağıtmaz ve geçmiş hafta kayıtlarını silmez.
export const recomputeWeekScores = internalMutation({
  args: { weekKey: v.number(), cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('weeklyLeaderboardStats')
      .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', args.weekKey))
      .paginate({ cursor: args.cursor ?? null, numItems: 50 });
    for (const stat of page.page) {
      await ctx.db.patch(stat._id, {
        points: weeklyLeaderboardPoints({
          profit: stat.profit,
          volume: stat.volume,
          sales: stat.sales,
          xp: stat.xp,
        }),
        updatedAt: Date.now(),
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.recomputeWeekScores, {
        weekKey: args.weekKey,
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, completed: page.isDone };
  },
});
