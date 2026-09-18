import { v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { applyXpAndPatch } from './lib/playerXp';
import { patchPlayerWithMetrics } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';

const DAY_MS = 24 * 60 * 60 * 1_000;
const ISTANBUL_UTC_OFFSET_MS = 3 * 60 * 60 * 1_000;

export type WheelReward = {
  kind: 'cash' | 'xp';
  amount: number;
  label: string;
  chancePercent: number;
};

// Görsel dilimler aynı büyüklüktedir; gerçek oranlar kullanıcıya çarkın bilgi
// panelinde açıkça gösterilir. Toplam her zaman tam olarak %100 olmalıdır.
export const DAILY_WHEEL_REWARDS: readonly WheelReward[] = [
  { kind: 'cash', amount: 50_000, label: '50.000 ₺', chancePercent: 30 },
  { kind: 'cash', amount: 75_000, label: '75.000 ₺', chancePercent: 20 },
  { kind: 'cash', amount: 100_000, label: '100.000 ₺', chancePercent: 14 },
  { kind: 'cash', amount: 150_000, label: '150.000 ₺', chancePercent: 8 },
  { kind: 'cash', amount: 250_000, label: '250.000 ₺', chancePercent: 4 },
  { kind: 'cash', amount: 500_000, label: '500.000 ₺', chancePercent: 1 },
  { kind: 'xp', amount: 100, label: '100 XP', chancePercent: 15 },
  { kind: 'xp', amount: 250, label: '250 XP', chancePercent: 8 },
] as const;

const rewardValidator = v.object({
  kind: v.union(v.literal('cash'), v.literal('xp')),
  amount: v.number(),
  label: v.string(),
  chancePercent: v.number(),
});

export function istanbulDayIndex(nowMs: number) {
  return Math.floor((nowMs + ISTANBUL_UTC_OFFSET_MS) / DAY_MS);
}

export function nextIstanbulMidnight(nowMs: number) {
  return (istanbulDayIndex(nowMs) + 1) * DAY_MS - ISTANBUL_UTC_OFFSET_MS;
}

export function wheelRewardIndex(randomValue: number) {
  const normalized = Number.isFinite(randomValue) ? Math.min(0.999999999999, Math.max(0, randomValue)) : 0;
  const targetPercent = normalized * 100;
  let cumulativePercent = 0;
  for (let index = 0; index < DAILY_WHEEL_REWARDS.length; index += 1) {
    cumulativePercent += DAILY_WHEEL_REWARDS[index].chancePercent;
    if (targetPercent < cumulativePercent) return index;
  }
  return DAILY_WHEEL_REWARDS.length - 1;
}

export const status = query({
  args: { refreshDay: v.number() },
  returns: v.union(v.null(), v.object({
    rewards: v.array(rewardValidator),
    canSpin: v.boolean(),
    lastRewardIndex: v.union(v.number(), v.null()),
    nextSpinAt: v.number(),
  })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const now = Date.now();
    const today = istanbulDayIndex(now);
    const row = await ctx.db.query('dailyWheelSpins').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const spunToday = row?.lastSpinDay === today;
    // refreshDay yalnızca sorgunun İstanbul gece yarısında yenilenmesini sağlar.
    void args.refreshDay;
    return {
      rewards: [...DAILY_WHEEL_REWARDS],
      canSpin: !spunToday,
      lastRewardIndex: spunToday ? row.rewardIndex : null,
      nextSpinAt: nextIstanbulMidnight(now),
    };
  },
});

export const spin = mutation({
  args: {},
  returns: v.object({
    rewardIndex: v.number(),
    reward: rewardValidator,
    nextSpinAt: v.number(),
  }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'spinDailyWheel', 5, 60_000);
    const now = Date.now();
    const today = istanbulDayIndex(now);
    const row = await ctx.db.query('dailyWheelSpins').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    if (row?.lastSpinDay === today) throw new Error('Bugünkü çark hakkını kullandın. Yarın tekrar çevirebilirsin.');

    const rewardIndex = wheelRewardIndex(Math.random());
    const reward = DAILY_WHEEL_REWARDS[rewardIndex];
    let reachedLevel = player.level;
    let levelBonus = 0;

    if (reward.kind === 'cash') {
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance + reward.amount });
    } else {
      const xpResult = await applyXpAndPatch(
        ctx,
        player,
        [{ reason: 'achievement', label: 'Günlük şans çarkı', amount: reward.amount }],
        (xp) => ({ balance: player.balance + levelUpBonus(player.level, xp.level) }),
      );
      reachedLevel = xpResult.level;
      levelBonus = levelUpBonus(player.level, xpResult.level);
      await recordWeeklyActivity(ctx, player, { xp: xpResult.xp - player.xp }, now);
    }

    if (row) await ctx.db.patch(row._id, { lastSpinDay: today, rewardIndex, updatedAt: now });
    else await ctx.db.insert('dailyWheelSpins', { playerId: player._id, lastSpinDay: today, rewardIndex, updatedAt: now });

    await insertNotification(ctx, {
      playerId: player._id,
      type: 'daily_wheel',
      title: 'Günlük çark ödülü',
      message: `${reward.label} kazandın ve ödülün hesabına eklendi.`,
      read: false,
      createdAt: now,
    });
    if (levelBonus > 0) await notifyLevelUp(ctx, player._id, reachedLevel, levelBonus, now);

    return { rewardIndex, reward, nextSpinAt: nextIstanbulMidnight(now) };
  },
});
