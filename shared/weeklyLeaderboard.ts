export type WeeklyLeague = 'bronze' | 'silver' | 'gold' | 'platinum' | 'legend';

export type WeeklyLeaderboardReward = {
  minRank: number;
  maxRank?: number;
  cash: number;
  xp: number;
  badgeId?: 'weekly-leader-gold' | 'weekly-leader-silver' | 'weekly-leader-bronze';
};

export const WEEKLY_LEAGUE_ORDER: readonly WeeklyLeague[] = ['bronze', 'silver', 'gold', 'platinum', 'legend'];

export const WEEKLY_LEAGUES: Record<WeeklyLeague, { label: string; rewards: readonly WeeklyLeaderboardReward[] }> = {
  bronze: { label: 'Bronz', rewards: [
    { minRank: 1, maxRank: 1, cash: 100_000, xp: 150, badgeId: 'weekly-leader-gold' },
    { minRank: 2, maxRank: 2, cash: 60_000, xp: 100, badgeId: 'weekly-leader-silver' },
    { minRank: 3, maxRank: 3, cash: 35_000, xp: 75, badgeId: 'weekly-leader-bronze' },
    { minRank: 4, maxRank: 10, cash: 25_000, xp: 30 },
  ] },
  silver: { label: 'Gümüş', rewards: [
    { minRank: 1, maxRank: 1, cash: 175_000, xp: 250, badgeId: 'weekly-leader-gold' },
    { minRank: 2, maxRank: 2, cash: 110_000, xp: 170, badgeId: 'weekly-leader-silver' },
    { minRank: 3, maxRank: 3, cash: 70_000, xp: 120, badgeId: 'weekly-leader-bronze' },
    { minRank: 4, maxRank: 10, cash: 35_000, xp: 45 },
  ] },
  gold: { label: 'Altın', rewards: [
    { minRank: 1, maxRank: 1, cash: 300_000, xp: 400, badgeId: 'weekly-leader-gold' },
    { minRank: 2, maxRank: 2, cash: 190_000, xp: 280, badgeId: 'weekly-leader-silver' },
    { minRank: 3, maxRank: 3, cash: 120_000, xp: 200, badgeId: 'weekly-leader-bronze' },
    { minRank: 4, maxRank: 10, cash: 50_000, xp: 70 },
  ] },
  platinum: { label: 'Platin', rewards: [
    { minRank: 1, maxRank: 1, cash: 500_000, xp: 650, badgeId: 'weekly-leader-gold' },
    { minRank: 2, maxRank: 2, cash: 325_000, xp: 450, badgeId: 'weekly-leader-silver' },
    { minRank: 3, maxRank: 3, cash: 200_000, xp: 320, badgeId: 'weekly-leader-bronze' },
    { minRank: 4, maxRank: 10, cash: 75_000, xp: 100 },
  ] },
  legend: { label: 'Efsane', rewards: [
    { minRank: 1, maxRank: 1, cash: 800_000, xp: 1_000, badgeId: 'weekly-leader-gold' },
    { minRank: 2, maxRank: 2, cash: 500_000, xp: 700, badgeId: 'weekly-leader-silver' },
    { minRank: 3, maxRank: 3, cash: 300_000, xp: 500, badgeId: 'weekly-leader-bronze' },
    { minRank: 4, maxRank: 10, cash: 100_000, xp: 150 },
  ] },
};

export const WEEKLY_LEADERBOARD_REWARDS = WEEKLY_LEAGUES.bronze.rewards;
export const WEEKLY_LEADERBOARD_BADGE_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;

export function weeklyLeaderboardRewardForRank(rank: number, league: WeeklyLeague = 'bronze') {
  if (!Number.isInteger(rank) || rank < 1) return null;
  return WEEKLY_LEAGUES[league].rewards.find(
    (reward) => rank >= reward.minRank && (reward.maxRank === undefined || rank <= reward.maxRank),
  ) ?? null;
}

export function weeklyLeaderboardPoints(activity: { sales?: number; buys?: number; profit?: number; volume?: number }) {
  const sales = Math.max(0, Math.trunc(activity.sales ?? 0));
  const buys = Math.max(0, Math.trunc(activity.buys ?? 0));
  const profit = Math.max(0, activity.profit ?? 0);
  const volume = Math.max(0, activity.volume ?? 0);
  return sales * 100 + buys * 40
    + Math.min(250, Math.floor(profit / 100_000) * 5)
    + Math.min(150, Math.floor(volume / 1_000_000) * 5);
}

export type WeeklyLeagueMovement = 'promote' | 'stay' | 'demote';

export function weeklyLeagueMovement(rank: number, groupSize: number): WeeklyLeagueMovement {
  if (groupSize < 10) return rank === 1 ? 'promote' : 'stay';
  if (rank <= 5) return 'promote';
  if (rank > groupSize - 5) return 'demote';
  return 'stay';
}

export function nextWeeklyLeague(league: WeeklyLeague, movement: WeeklyLeagueMovement): WeeklyLeague {
  const index = WEEKLY_LEAGUE_ORDER.indexOf(league);
  if (movement === 'promote') return WEEKLY_LEAGUE_ORDER[Math.min(WEEKLY_LEAGUE_ORDER.length - 1, index + 1)];
  if (movement === 'demote') return WEEKLY_LEAGUE_ORDER[Math.max(0, index - 1)];
  return league;
}

export function weeklyRewardRangeLabel(reward: WeeklyLeaderboardReward) {
  if (reward.maxRank === undefined) return `${reward.minRank}+`;
  if (reward.minRank === reward.maxRank) return `${reward.minRank}.`;
  return `${reward.minRank}–${reward.maxRank}`;
}
