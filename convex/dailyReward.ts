import { mutation } from './functions';
import { v } from 'convex/values';

import { query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { calendarDayIndex } from './lib/calendar';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { applyXpAndPatch } from './lib/playerXp';
import { DAILY_REWARD_CASH, DAILY_REWARD_XP } from '../shared/economyConfig';
import { insertNotification } from './lib/commonCounters';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// 7 günlük yenilenen giriş ödül takvimi. Ardışık günlerde girince ilerler; bir gün
// kaçırılırsa 1. güne döner. 7. gün büyük ödül; sonra döngü baştan yenilenir.
export const DAILY_REWARDS: { cash: number; xp: number }[] = [
  { cash: DAILY_REWARD_CASH[0], xp: DAILY_REWARD_XP[0] },
  { cash: DAILY_REWARD_CASH[1], xp: DAILY_REWARD_XP[1] },
  { cash: DAILY_REWARD_CASH[2], xp: DAILY_REWARD_XP[2] },
  { cash: DAILY_REWARD_CASH[3], xp: DAILY_REWARD_XP[3] },
  { cash: DAILY_REWARD_CASH[4], xp: DAILY_REWARD_XP[4] },
  { cash: DAILY_REWARD_CASH[5], xp: DAILY_REWARD_XP[5] },
  { cash: DAILY_REWARD_CASH[6], xp: DAILY_REWARD_XP[6] },
];

// Bugün alınacak konum: dün alındıysa bir ilerler, boşluk varsa 1'e döner.
function nextDayIndex(row: { lastClaimDay: number; dayIndex: number } | null, today: number): number {
  if (!row) return 1;
  if (row.lastClaimDay === today - 1) return (row.dayIndex % 7) + 1;
  return 1;
}

export function dayIndexFromRefreshKey(refreshKey: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refreshKey)) throw new Error('Geçersiz günlük yenileme anahtarı.');
  const timestamp = Date.parse(`${refreshKey}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp)) throw new Error('Geçersiz günlük yenileme anahtarı.');
  return calendarDayIndex(timestamp);
}

export const status = query({
  // Gün sınırında istemcinin tazelenmesi için takvim günü anahtarı. Dakikalık
  // değil günlük çözünürlükte olduğu için sorgu yükü doğurmaz.
  args: { refreshKey: v.string() },
  returns: v.union(v.null(), v.object({
    rewards: v.array(v.object({ cash: v.number(), xp: v.number() })),
    dayIndex: v.number(),
    claimedToday: v.boolean(),
    canClaim: v.boolean(),
    streak: v.number(),
  })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const today = dayIndexFromRefreshKey(args.refreshKey);
    const row = await ctx.db.query('dailyRewards').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const claimedToday = Boolean(row && row.lastClaimDay === today);
    const dayIndex = claimedToday ? row!.dayIndex : nextDayIndex(row ?? null, today);
    return {
      // Günlük ödül bütün oyuncularda eşittir; bakiyeye göre azaltma uygulanmaz.
      rewards: DAILY_REWARDS,
      dayIndex, // bugün alınacak/alınan gün (1..7)
      claimedToday,
      canClaim: !claimedToday,
      streak: claimedToday ? row!.dayIndex : (row && row.lastClaimDay === today - 1 ? row.dayIndex : 0),
    };
  },
});

export const claim = mutation({
  args: {},
  returns: v.object({ dayIndex: v.number(), cash: v.number(), xp: v.number() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'claimDailyReward', 10, 60_000);
    const now = Date.now();
    const today = calendarDayIndex(now);
    const row = await ctx.db.query('dailyRewards').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    if (row && row.lastClaimDay === today) throw new Error('Bugünkü ödülü zaten aldın. Yarın tekrar gel.');

    const dayIndex = nextDayIndex(row ?? null, today);
    const reward = DAILY_REWARDS[dayIndex - 1];
    const { cash } = reward;
    const xpRes = await applyXpAndPatch(
      ctx,
      player,
      [{ reason: 'achievement', label: `Günlük ödül (${dayIndex}. gün)`, amount: reward.xp }],
      (xp) => ({ balance: player.balance + cash + levelUpBonus(player.level, xp.level) }),
    );
    const bonus = levelUpBonus(player.level, xpRes.level);
    await recordWeeklyActivity(ctx, player, { xp: xpRes.xp - player.xp }, now);
    await notifyLevelUp(ctx, player._id, xpRes.level, bonus);

    if (row) await ctx.db.patch(row._id, { lastClaimDay: today, dayIndex, updatedAt: now });
    else await ctx.db.insert('dailyRewards', { playerId: player._id, lastClaimDay: today, dayIndex, updatedAt: now });

    await insertNotification(ctx, {
      playerId: player._id,
      type: 'daily_reward',
      title: `Günlük ödül alındı · ${dayIndex}. gün`,
      message: `+${fmt(cash)} ₺ ve +${reward.xp} XP hesabına eklendi.${dayIndex === 7 ? ' Haftalık takvimi tamamladın! Yarın yeni döngü başlıyor.' : ''}`,
      read: false,
      createdAt: now,
    });
    return { dayIndex, cash, xp: reward.xp };
  },
});
