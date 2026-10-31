import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { weeklyLeaderboardPoints, type WeeklyLeague } from '../../shared/weeklyLeaderboard';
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
  buys?: number;
  xp?: number;
  missionCompletions?: number;
  trades?: number;
};

export async function assignWeeklyLeaderboardGroup(
  ctx: MutationCtx,
  weekKey: number,
  league: WeeklyLeague,
  now = Date.now(),
) {
  const latestGroup = (await ctx.db.query('weeklyLeaderboardGroups')
    .withIndex('by_weekKey_and_league_and_group', (q) => q.eq('weekKey', weekKey).eq('league', league))
    .order('desc')
    .take(1))[0];
  const group = latestGroup && latestGroup.memberCount < 30 ? latestGroup.group : (latestGroup?.group ?? 0) + 1;
  if (latestGroup && latestGroup.group === group) {
    await ctx.db.patch(latestGroup._id, { memberCount: latestGroup.memberCount + 1 });
  } else {
    await ctx.db.insert('weeklyLeaderboardGroups', { weekKey, league, group, memberCount: 1, createdAt: now });
  }
  return group;
}

export async function recordWeeklyActivity(
  ctx: MutationCtx,
  player: Pick<Doc<'players'>, '_id' | 'role' | 'username' | 'leaderboardLeague'>,
  activity: WeeklyActivity,
  now = Date.now(),
) {
  if (player.role !== 'player' || isSystemUsername(player.username)) return;
  // Callers may carry a partial or pre-update player snapshot. Check current ownership.
  const currentPlayer = await ctx.db.get(player._id);
  if (!currentPlayer || currentPlayer.gallery) return;
  const profit = activity.profit ?? 0;
  const volume = Math.max(0, activity.volume ?? 0);
  const sales = Math.max(0, Math.trunc(activity.sales ?? 0));
  const buys = Math.max(0, Math.trunc(activity.buys ?? 0));
  const xp = Math.max(0, Math.trunc(activity.xp ?? 0));
  const missionCompletions = Math.max(0, Math.trunc(activity.missionCompletions ?? 0));
  const trades = Math.max(0, Math.trunc(activity.trades ?? 0));
  if (profit === 0 && volume === 0 && sales === 0 && buys === 0 && xp === 0 && missionCompletions === 0 && trades === 0) return;

  const { weekKey } = istanbulWeekWindow(now);
  const current = await ctx.db
    .query('weeklyLeaderboardStats')
    .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', weekKey).eq('playerId', player._id))
    .unique();
  if (current) {
    const league: WeeklyLeague = current.league ?? player.leaderboardLeague ?? 'bronze';
    const group = current.group ?? await assignWeeklyLeaderboardGroup(ctx, weekKey, league, now);
    const next = {
      profit: current.profit + profit,
      volume: current.volume + volume,
      sales: current.sales + sales,
      buys: (current.buys ?? 0) + buys,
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
        buys: next.buys,
      }),
      league,
      group,
      updatedAt: now,
    });
    return;
  }
  const league: WeeklyLeague = player.leaderboardLeague ?? 'bronze';
  const group = await assignWeeklyLeaderboardGroup(ctx, weekKey, league, now);
  await ctx.db.insert('weeklyLeaderboardStats', {
    weekKey,
    playerId: player._id as Id<'players'>,
    points: weeklyLeaderboardPoints({ profit, volume, sales, buys }),
    profit,
    volume,
    sales,
    buys,
    xp,
    missionCompletions,
    trades,
    tieBreaker: -now,
    league,
    group,
    updatedAt: now,
  });
}
