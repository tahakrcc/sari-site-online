import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { weeklyLeaderboardPoints } from '../../shared/weeklyLeaderboard';
import { isSystemUsername } from './systemAccounts';

const HOUR = 60 * 60 * 1_000;
const DAY = 24 * HOUR;
const ISTANBUL_UTC_OFFSET = 3 * HOUR;

// Türkiye 2016'dan beri kalıcı UTC+3 kullanıyor. Haftayı İstanbul'da Pazartesi
// 00.00'da başlatıp gerçek UTC zaman damgasına geri çeviriyoruz.
export function istanbulWeekWindow(nowMs: number) {
  const localClock = new Date(nowMs + ISTANBUL_UTC_OFFSET);
  const weekday = localClock.getUTCDay() || 7;
  const localMonday = Date.UTC(
    localClock.getUTCFullYear(),
    localClock.getUTCMonth(),
    localClock.getUTCDate(),
  ) - (weekday - 1) * DAY;
  const start = localMonday - ISTANBUL_UTC_OFFSET;
  return { weekKey: Math.floor(start / (7 * DAY)), start, end: start + 7 * DAY };
}

export type WeeklyActivity = {
  profit?: number;
  volume?: number;
  sales?: number;
  xp?: number;
  missionCompletions?: number;
  trades?: number;
};

export async function recordWeeklyActivity(
  ctx: MutationCtx,
  player: Pick<Doc<'players'>, '_id' | 'role' | 'username'>,
  activity: WeeklyActivity,
  now = Date.now(),
) {
  if (player.role !== 'player' || isSystemUsername(player.username)) return;
  const profit = activity.profit ?? 0;
  const volume = Math.max(0, activity.volume ?? 0);
  const sales = Math.max(0, Math.trunc(activity.sales ?? 0));
  const xp = Math.max(0, Math.trunc(activity.xp ?? 0));
  const missionCompletions = Math.max(0, Math.trunc(activity.missionCompletions ?? 0));
  const trades = Math.max(0, Math.trunc(activity.trades ?? 0));
  if (profit === 0 && volume === 0 && sales === 0 && xp === 0 && missionCompletions === 0 && trades === 0) return;

  const { weekKey } = istanbulWeekWindow(now);
  const current = await ctx.db
    .query('weeklyLeaderboardStats')
    .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', weekKey).eq('playerId', player._id))
    .unique();
  if (current) {
    const next = {
      profit: current.profit + profit,
      volume: current.volume + volume,
      sales: current.sales + sales,
      xp: current.xp + xp,
      missionCompletions: current.missionCompletions + missionCompletions,
      trades: current.trades + trades,
    };
    await ctx.db.patch(current._id, {
      ...next,
      points: weeklyLeaderboardPoints({
        profit: next.profit,
        volume: next.volume,
        sales: next.sales,
        xp: next.xp,
      }),
      updatedAt: now,
    });
    return;
  }
  await ctx.db.insert('weeklyLeaderboardStats', {
    weekKey,
    playerId: player._id as Id<'players'>,
    points: weeklyLeaderboardPoints({ profit, volume, sales, xp }),
    profit,
    volume,
    sales,
    xp,
    missionCompletions,
    trades,
    tieBreaker: -now,
    updatedAt: now,
  });
}
