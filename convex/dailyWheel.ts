import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';

import { query } from './_generated/server';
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
// Reklam ödülleri hesaba bağlı XP'dir; oyuncular arasında devredilemez.
export const AD_WHEEL_REWARDS: readonly WheelReward[] = [
  { kind: 'xp', amount: 75, label: '75 XP', chancePercent: 30 },
  { kind: 'xp', amount: 100, label: '100 XP', chancePercent: 25 },
  { kind: 'xp', amount: 150, label: '150 XP', chancePercent: 20 },
  { kind: 'xp', amount: 200, label: '200 XP', chancePercent: 12 },
  { kind: 'xp', amount: 300, label: '300 XP', chancePercent: 7 },
  { kind: 'xp', amount: 500, label: '500 XP', chancePercent: 4 },
  { kind: 'xp', amount: 1_000, label: '1.000 XP', chancePercent: 1 },
  { kind: 'xp', amount: 2_000, label: '2.000 XP', chancePercent: 1 },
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

export function wheelRewardIndex(randomValue: number, rewards: readonly WheelReward[] = DAILY_WHEEL_REWARDS) {
  const normalized = Number.isFinite(randomValue) ? Math.min(0.999999999999, Math.max(0, randomValue)) : 0;
  const targetPercent = normalized * 100;
  let cumulativePercent = 0;
  for (let index = 0; index < rewards.length; index += 1) {
    cumulativePercent += rewards[index].chancePercent;
    if (targetPercent < cumulativePercent) return index;
  }
  return rewards.length - 1;
}

export const status = query({
  args: { refreshDay: v.number() },
  returns: v.union(v.null(), v.object({
    rewards: v.array(rewardValidator),
    adRewards: v.array(rewardValidator),
    canSpin: v.boolean(),
    canAdSpin: v.boolean(),
    adRewardIndex: v.union(v.number(), v.null()),
    pendingAdNonce: v.union(v.string(), v.null()),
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
    const adIntent = await ctx.db.query('dailyWheelAdIntents').withIndex('by_player_day', q => q.eq('playerId', player._id).eq('dayIndex', today)).unique();
    // refreshDay yalnızca sorgunun İstanbul gece yarısında yenilenmesini sağlar.
    void args.refreshDay;
    return {
      rewards: [...DAILY_WHEEL_REWARDS],
      adRewards: [...AD_WHEEL_REWARDS],
      canSpin: !spunToday,
      canAdSpin: spunToday && !adIntent?.completedAt,
      adRewardIndex: adIntent?.completedAt ? adIntent.rewardIndex ?? null : null,
      pendingAdNonce: adIntent && !adIntent.completedAt && adIntent.expiresAt + 15 * 60_000 > now ? adIntent.nonce : null,
      lastRewardIndex: spunToday ? row.rewardIndex : null,
      nextSpinAt: nextIstanbulMidnight(now),
    };
  },
});

export const createAdIntent = mutation({
  args: {},
  returns: v.object({ nonce: v.string(), accountToken: v.string(), expiresAt: v.number(), resumed: v.boolean() }),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'dailyWheelAd', 6, 60_000);
    const now = Date.now(), dayIndex = istanbulDayIndex(now);
    const free = await ctx.db.query('dailyWheelSpins').withIndex('by_player', q => q.eq('playerId', player._id)).unique();
    if (free?.lastSpinDay !== dayIndex) throw new Error('Önce ücretsiz çark hakkını kullan.');
    const existing = await ctx.db.query('dailyWheelAdIntents').withIndex('by_player_day', q => q.eq('playerId', player._id).eq('dayIndex', dayIndex)).unique();
    if (existing?.completedAt) throw new Error('Bugünkü reklamlı çark hakkını kullandın.');
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    if (existing && existing.expiresAt > 0 && existing.expiresAt + 15 * 60_000 > now) {
      return { nonce: existing.nonce, accountToken, expiresAt: existing.expiresAt + 15 * 60_000, resumed: true };
    }
    const nonce = `wheel-${crypto.randomUUID()}`, expiresAt = now + 10 * 60_000;
    if (existing) await ctx.db.patch(existing._id, { nonce, expiresAt, completedAt: undefined, rewardIndex: undefined, accountToken: undefined, providerTransactionId: undefined });
    else await ctx.db.insert('dailyWheelAdIntents', { playerId: player._id, dayIndex, nonce, expiresAt });
    return { nonce, accountToken, expiresAt: expiresAt + 15 * 60_000, resumed: false };
  },
});

export const adIntentStatus = query({
  args: { nonce: v.string() },
  returns: v.object({ state: v.union(v.literal('pending'), v.literal('completed'), v.literal('expired')), expiresAt: v.number() }),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('dailyWheelAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (!intent || intent.playerId !== player._id) throw new Error('Reklam isteği bulunamadı.');
    return { state: intent.completedAt ? 'completed' as const : intent.expiresAt === 0 ? 'expired' as const : 'pending' as const,
      expiresAt: intent.expiresAt > 0 ? intent.expiresAt + 15 * 60_000 : 0 };
  },
});

export const cancelAdIntent = mutation({
  args: { nonce: v.string() }, returns: v.null(),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('dailyWheelAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (intent?.playerId === player._id && !intent.completedAt) await ctx.db.patch(intent._id, { expiresAt: 0 });
    return null;
  },
});

// Yalnızca imzası doğrulanmış AdMob geri çağrısı veya yerel test bunu çalıştırır.
export const grantAdSpin = internalMutation({
  args: { nonce: v.string(), accountToken: v.string(), providerTransactionId: v.string(), callbackTimestamp: v.number() },
  returns: v.object({ duplicate: v.boolean(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const intent = await ctx.db.query('dailyWheelAdIntents').withIndex('by_nonce', q => q.eq('nonce', args.nonce)).unique();
    const used = await ctx.db.query('dailyWheelAdIntents').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (used) {
      if (used.nonce !== args.nonce || used.accountToken !== args.accountToken) throw new Error('Reklam işlemi eşleşmiyor.');
      return { duplicate: true, expiresAt: used.expiresAt + 15 * 60_000 };
    }
    if (await ctx.db.query('adRewardTransactions').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()
      || await ctx.db.query('tkChestAdDays').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()
      || await ctx.db.query('carQuizAdRewards').withIndex('by_providerTransactionId', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()) {
      throw new Error('Reklam işlemi zaten kullanıldı.');
    }
    const now = Date.now();
    if (!intent || intent.completedAt || intent.expiresAt <= 0 || !Number.isSafeInteger(args.callbackTimestamp)
      || args.callbackTimestamp > intent.expiresAt || args.callbackTimestamp < intent.expiresAt - 10 * 60_000
      || Math.abs(now - args.callbackTimestamp) > 15 * 60_000) throw new Error('Reklam doğrulama süresi geçersiz.');
    const player = await ctx.db.get(intent.playerId);
    if (!player || player.iapAccountToken !== args.accountToken) throw new Error('Reklam hesabı eşleşmiyor.');
    const rewardIndex = wheelRewardIndex(Math.random(), AD_WHEEL_REWARDS);
    const reward = AD_WHEEL_REWARDS[rewardIndex];
    const xpResult = await applyXpAndPatch(ctx, player,
      [{ reason: 'achievement', label: 'Reklamlı şans çarkı', amount: reward.amount }],
      xp => ({ balance: player.balance + levelUpBonus(player.level, xp.level) }));
    const levelBonus = levelUpBonus(player.level, xpResult.level);
    await recordWeeklyActivity(ctx, player, { xp: xpResult.xp - player.xp }, now);
    await ctx.db.patch(intent._id, { completedAt: now, rewardIndex, accountToken: args.accountToken, providerTransactionId: args.providerTransactionId });
    await insertNotification(ctx, { playerId: player._id, type: 'daily_wheel', title: 'Reklamlı çark ödülü',
      message: `${reward.label} kazandın ve ödülün hesabına eklendi.`, read: false, createdAt: now });
    if (levelBonus > 0) await notifyLevelUp(ctx, player._id, xpResult.level, levelBonus, now);
    return { duplicate: false, expiresAt: intent.expiresAt + 15 * 60_000 };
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
