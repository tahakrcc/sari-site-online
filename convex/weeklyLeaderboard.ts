import { internalMutation } from './functions';
import { v } from 'convex/values';
import { query, type MutationCtx } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer } from './lib/players';
import { blockedPlayerIds } from './lib/blocks';
import { isSystemUsername } from './lib/systemAccounts';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { assignWeeklyLeaderboardGroup, istanbulWeekWindow } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';
import { insertNotification } from './lib/commonCounters';
import {
  WEEKLY_LEADERBOARD_BADGE_DURATION_MS,
  WEEKLY_LEAGUES,
  nextWeeklyLeague,
  weeklyLeagueMovement,
  weeklyLeaderboardPoints,
  weeklyLeaderboardRewardForRank,
  type WeeklyLeague,
} from '../shared/weeklyLeaderboard';

const DAY = 24 * 60 * 60 * 1_000;
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

const nullableNumber = v.union(v.number(), v.null());
const nullableString = v.union(v.string(), v.null());
const nullableReward = v.union(v.object({ cash: v.number(), xp: v.number() }), v.null());

async function migrateWeekPage(ctx: MutationCtx, weekKey: number, cursor?: string) {
  const page = await ctx.db.query('weeklyLeaderboardStats')
    .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', weekKey))
    .paginate({ cursor: cursor ?? null, numItems: 50 });
  for (const stat of page.page) {
    const player = await ctx.db.get(stat.playerId);
    const league: WeeklyLeague = stat.league ?? player?.leaderboardLeague ?? 'bronze';
    const group = stat.group ?? await assignWeeklyLeaderboardGroup(ctx, weekKey, league);
    await ctx.db.patch(stat._id, {
      points: weeklyLeaderboardPoints({
        profit: stat.profit,
        volume: stat.volume,
        sales: stat.sales,
        buys: stat.buys ?? 0,
      }),
      league,
      group,
      updatedAt: Date.now(),
    });
  }
  return page;
}

export const leaderboard = query({
  // refreshKey: istemci İstanbul hafta-tazeleme anahtarı (hafta penceresi devrilince reaktif). Handler yok sayar.
  args: { refreshKey: v.optional(v.number()) },
  returns: v.object({
    weekKey: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
    league: v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend')),
    leagueLabel: v.string(),
    group: nullableNumber,
    groupSize: v.number(),
    movement: v.union(v.literal('promote'), v.literal('stay'), v.literal('demote'), v.null()),
    nextLeagueLabel: nullableString,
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
      buys: v.number(),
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
      buys: v.number(),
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
    const week = istanbulWeekWindow(Date.now());
    const myStats = me && !me.gallery
      ? await ctx.db.query('weeklyLeaderboardStats')
        .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', me._id))
        .unique()
      : null;
    const league: WeeklyLeague = myStats?.league ?? me?.leaderboardLeague ?? 'bronze';
    const group = myStats?.group ?? null;
    const stats = group === null ? [] : await ctx.db.query('weeklyLeaderboardStats')
      .withIndex('by_weekKey_and_league_and_group_and_points', (q) => q.eq('weekKey', week.weekKey).eq('league', league).eq('group', group).gt('points', 0))
      .order('desc')
      .take(30);
    const hydrated = await Promise.all(stats.map(async (stat) => ({ stat, player: await ctx.db.get(stat.playerId) })));
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id, stats.map((stat) => stat.playerId)) : new Set<string>();
    const eligible = hydrated.filter(({ player }) => player && player.role === 'player' && !player.gallery && !isSystemUsername(player.username));
    const visible = eligible.map((item, index) => ({ ...item, actualRank: index + 1 })).filter(({ player }) => (
      player
      && player.role === 'player'
      && !isSystemUsername(player.username)
      && !blockedIds.has(player._id)
    ));
    const entries = visible.map(({ stat, player, actualRank }) => ({
      rank: actualRank,
      id: player!._id,
      displayName: player!.gallery?.name ?? player!.displayName,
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
      buys: stat.buys ?? 0,
      xp: stat.xp,
      isMe: me ? player!._id === me._id : false,
    }));

    const pointsTop = eligible.map(({ stat }) => stat);
    const pointsIndex = me ? pointsTop.findIndex((stat) => stat.playerId === me._id) : -1;
    const myRank = pointsIndex >= 0 ? pointsIndex + 1 : null;
    const estimatedReward = myStats && myStats.points > 0
      ? weeklyLeaderboardRewardForRank(myRank ?? 31, league)
      : null;
    const rewardIndex = estimatedReward
      ? WEEKLY_LEAGUES[league].rewards.findIndex((reward) => reward.minRank === estimatedReward.minRank)
      : -1;
    const betterReward = rewardIndex > 0 ? WEEKLY_LEAGUES[league].rewards[rewardIndex - 1] : null;
    const betterTargetRank = betterReward?.maxRank ?? betterReward?.minRank;
    const targetStat = betterTargetRank ? pointsTop[betterTargetRank - 1] : null;
    const nextRewardTier = myStats && betterReward && targetStat ? {
      targetRank: betterTargetRank!,
      pointsNeeded: Math.max(1, targetStat.points - myStats.points + 1),
      cash: betterReward.cash,
      xp: betterReward.xp,
    } : null;

    const previousTop = group === null ? [] : await ctx.db.query('weeklyLeaderboardRewards')
      .withIndex('by_weekKey_and_league_and_group_and_rank', (q) => q
        .eq('weekKey', week.weekKey - 1)
        .eq('league', league)
        .eq('group', group)
        .lte('rank', 3))
      .take(3);
    const previousWinners = await Promise.all(previousTop.map(async (reward) => {
      const player = await ctx.db.get(reward.playerId);
      return player && !player.gallery ? {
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
      league,
      leagueLabel: WEEKLY_LEAGUES[league].label,
      group,
      groupSize: eligible.length,
      movement: myRank ? weeklyLeagueMovement(myRank, eligible.length) : null,
      nextLeagueLabel: myRank ? WEEKLY_LEAGUES[nextWeeklyLeague(league, weeklyLeagueMovement(myRank, eligible.length))].label : null,
      entries,
      myRank,
      myRankLabel: myStats?.points ? (myRank ? `#${myRank}` : '100+') : null,
      myStats: myStats ? {
        points: myStats.points,
        profit: myStats.profit,
        volume: myStats.volume,
        sales: myStats.sales,
        buys: myStats.buys ?? 0,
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
  args: { now: v.optional(v.number()), weekKey: v.optional(v.number()), cursor: v.optional(v.string()) },
  returns: v.object({ started: v.boolean(), weekKey: v.number() }),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const previous = istanbulWeekWindow(now - 7 * DAY);
    const weekKey = args.weekKey ?? previous.weekKey;
    const existing = await ctx.db.query('weeklyLeaderboardRuns')
      .withIndex('by_weekKey', (q) => q.eq('weekKey', weekKey))
      .unique();
    if (existing) return { started: false, weekKey };

    // Eski sürümden kalan league/group alanları boş satırlar indeks sorgularında
    // görünmez. Ödül koşusunu başlatmadan önce bütün haftayı tamamlayarak hiçbir
    // oyuncunun sıralama veya ödül dışında kalmamasını garanti et.
    const migrated = await migrateWeekPage(ctx, weekKey, args.cursor);
    if (!migrated.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.beginFinalization, {
        now,
        weekKey,
        cursor: migrated.continueCursor,
      });
      return { started: false, weekKey };
    }

    await ctx.db.insert('weeklyLeaderboardRuns', {
      weekKey,
      status: 'running',
      processedCount: 0,
      startedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.finalizeBatch, {
      weekKey,
      nextRank: 1,
    });
    return { started: true, weekKey };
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

    const page = await ctx.db.query('weeklyLeaderboardGroups')
      .withIndex('by_weekKey', (q) => q.eq('weekKey', args.weekKey))
      .paginate({ cursor: args.cursor ?? null, numItems: 1 });
    const now = Date.now();
    let processed = 0;
    for (const leagueGroup of page.page) {
      const groupStats = await ctx.db.query('weeklyLeaderboardStats')
        .withIndex('by_weekKey_and_league_and_group_and_points', (q) => q
          .eq('weekKey', args.weekKey)
          .eq('league', leagueGroup.league)
          .eq('group', leagueGroup.group)
          .gt('points', 0))
        .order('desc')
        .take(30);
      processed += groupStats.length;
      const eligibleStats = [];
      for (const stat of groupStats) {
        const player = await ctx.db.get(stat.playerId);
        if (player && player.role === 'player' && !player.gallery && !isSystemUsername(player.username)) eligibleStats.push(stat);
      }
      for (const [index, stat] of eligibleStats.entries()) {
        const rank = index + 1;
        const existingReward = await ctx.db.query('weeklyLeaderboardRewards')
          .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', args.weekKey).eq('playerId', stat.playerId))
          .unique();
        if (existingReward) continue;
        const player = await ctx.db.get(stat.playerId);
        if (!player || player.gallery || player.role !== 'player' || isSystemUsername(player.username)) continue;
        const movement = weeklyLeagueMovement(rank, eligibleStats.length);
        const nextLeague = nextWeeklyLeague(leagueGroup.league, movement);
        const reward = weeklyLeaderboardRewardForRank(rank, leagueGroup.league);
        let levelBonus = 0;
        let nextLevel = player.level;
        if (reward) {
          const xpPatch = await applyXpAndPatch(
            ctx,
            player,
            [{ reason: 'achievement', label: `Haftalık ${WEEKLY_LEAGUES[leagueGroup.league].label} ligi: ${rank}. sıra`, amount: reward.xp }],
            (xp) => ({
              leaderboardLeague: nextLeague,
              balance: player.balance + reward.cash + levelUpBonus(player.level, xp.level),
              ...(reward.badgeId ? {
                temporaryBadgeId: reward.badgeId,
                temporaryBadgeExpiresAt: now + WEEKLY_LEADERBOARD_BADGE_DURATION_MS,
                equippedBadgeId: reward.badgeId,
              } : {}),
            }),
          );
          nextLevel = xpPatch.level;
          levelBonus = levelUpBonus(player.level, xpPatch.level);
        } else {
          await ctx.db.patch(player._id, { leaderboardLeague: nextLeague });
        }
        await ctx.db.insert('weeklyLeaderboardRewards', {
          weekKey: args.weekKey,
          playerId: player._id,
          rank,
          points: stat.points,
          cash: reward?.cash ?? 0,
          xp: reward?.xp ?? 0,
          badgeId: reward?.badgeId,
          league: leagueGroup.league,
          group: leagueGroup.group,
          movement,
          nextLeague,
          createdAt: now,
        });
        const leagueChange = nextLeague === leagueGroup.league
          ? `${WEEKLY_LEAGUES[leagueGroup.league].label} liginde kaldın.`
          : `${WEEKLY_LEAGUES[nextLeague].label} ligine ${movement === 'promote' ? 'yükseldin' : 'düştün'}.`;
        const rewardMessage = reward
          ? ` ${fmt(reward.cash)} ₺ ve ${fmt(reward.xp)} XP hesabına eklendi.${reward.badgeId ? ' 7 günlük özel rozetin otomatik takıldı.' : ''}`
          : '';
        await insertNotification(ctx, {
          playerId: player._id,
          type: 'weekly_leaderboard_reward',
          title: `${WEEKLY_LEAGUES[leagueGroup.league].label} ligi: ${rank}. sıra`,
          message: `Haftayı grubunda ${rank}. sırada tamamladın. ${leagueChange}${rewardMessage}`,
          read: false,
          createdAt: now,
        });
        if (reward) await notifyLevelUp(ctx, player._id, nextLevel, levelBonus, now);
      }
    }

    const processedCount = run.processedCount + processed;
    await ctx.db.patch(run._id, { processedCount });
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.finalizeBatch, {
        weekKey: args.weekKey,
        nextRank: 1,
        cursor: page.continueCursor,
      });
      return { processed, completed: false };
    }
    await ctx.db.patch(run._id, { status: 'completed', processedCount, completedAt: now });
    return { processed, completed: true };
  },
});

export const cleanupExpiredBadges = internalMutation({
  args: {},
  returns: v.object({ cleaned: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query('players')
      // Missing optional fields sort before timestamps; exclude them so cleaned
      // players cannot be selected again by the next scheduled batch.
      .withIndex('by_temporaryBadgeExpiresAt', (q) => q.gt('temporaryBadgeExpiresAt', undefined).lt('temporaryBadgeExpiresAt', now))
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
    const page = await migrateWeekPage(ctx, args.weekKey, args.cursor);
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.recomputeWeekScores, {
        weekKey: args.weekKey,
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, completed: page.isDone };
  },
});

// Açık haftadaki eski satırları deploy sonrası kendiliğinden düzeltir. İşlem
// idempotenttir; normal aktivite akışı da dokunduğu satırı anında tamamlar.
export const migrateOpenWeek = internalMutation({
  args: {},
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx) => {
    const { weekKey } = istanbulWeekWindow(Date.now());
    const page = await migrateWeekPage(ctx, weekKey);
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.weeklyLeaderboard.recomputeWeekScores, {
        weekKey,
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, completed: page.isDone };
  },
});
