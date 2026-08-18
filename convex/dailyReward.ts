import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { calendarDayIndex } from './lib/calendar';
import { applyXp } from './lib/xp';
import { levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// 7 günlük yenilenen giriş ödül takvimi. Ardışık günlerde girince ilerler; bir gün
// kaçırılırsa 1. güne döner. 7. gün büyük ödül; sonra döngü baştan yenilenir.
export const DAILY_REWARDS: { cash: number; xp: number }[] = [
  { cash: 50_000, xp: 20 },
  { cash: 75_000, xp: 25 },
  { cash: 100_000, xp: 30 },
  { cash: 150_000, xp: 40 },
  { cash: 200_000, xp: 50 },
  { cash: 300_000, xp: 60 },
  { cash: 500_000, xp: 100 },
];

// Bugün alınacak konum: dün alındıysa bir ilerler, boşluk varsa 1'e döner.
function nextDayIndex(row: { lastClaimDay: number; dayIndex: number } | null, today: number): number {
  if (!row) return 1;
  if (row.lastClaimDay === today - 1) return (row.dayIndex % 7) + 1;
  return 1;
}

export const status = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const today = calendarDayIndex(Date.now());
    const row = await ctx.db.query('dailyRewards').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const claimedToday = Boolean(row && row.lastClaimDay === today);
    const dayIndex = claimedToday ? row!.dayIndex : nextDayIndex(row ?? null, today);
    return {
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
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'claimDailyReward', 10, 60_000);
    const now = Date.now();
    const today = calendarDayIndex(now);
    const row = await ctx.db.query('dailyRewards').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    if (row && row.lastClaimDay === today) throw new Error('Bugünkü ödülü zaten aldın. Yarın tekrar gel.');

    const dayIndex = nextDayIndex(row ?? null, today);
    const reward = DAILY_REWARDS[dayIndex - 1];
    const xpRes = applyXp(player, [{ reason: 'achievement', label: `Günlük ödül (${dayIndex}. gün)`, amount: reward.xp }]);
    const bonus = levelUpBonus(player.level, xpRes.level);
    await ctx.db.patch(player._id, { balance: player.balance + reward.cash + bonus, ...xpRes });
    await notifyLevelUp(ctx, player._id, xpRes.level, bonus);

    if (row) await ctx.db.patch(row._id, { lastClaimDay: today, dayIndex, updatedAt: now });
    else await ctx.db.insert('dailyRewards', { playerId: player._id, lastClaimDay: today, dayIndex, updatedAt: now });

    await ctx.db.insert('notifications', {
      playerId: player._id,
      type: 'daily_reward',
      title: `Günlük ödül alındı · ${dayIndex}. gün`,
      message: `+${fmt(reward.cash)} ₺ ve +${reward.xp} XP hesabına eklendi.${dayIndex === 7 ? ' Haftalık takvimi tamamladın! Yarın yeni döngü başlıyor.' : ''}`,
      read: false,
      createdAt: now,
    });
    return { dayIndex, cash: reward.cash, xp: reward.xp };
  },
});
