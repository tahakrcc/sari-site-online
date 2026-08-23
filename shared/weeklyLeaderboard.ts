export type WeeklyLeaderboardReward = {
  minRank: number;
  maxRank?: number;
  cash: number;
  xp: number;
  badgeId?: 'weekly-leader-gold' | 'weekly-leader-silver' | 'weekly-leader-bronze';
};

export const WEEKLY_LEADERBOARD_REWARDS: readonly WeeklyLeaderboardReward[] = [
  { minRank: 1, maxRank: 1, cash: 500_000, xp: 1_000, badgeId: 'weekly-leader-gold' },
  { minRank: 2, maxRank: 2, cash: 350_000, xp: 750, badgeId: 'weekly-leader-silver' },
  { minRank: 3, maxRank: 3, cash: 250_000, xp: 600, badgeId: 'weekly-leader-bronze' },
  { minRank: 4, maxRank: 10, cash: 150_000, xp: 400 },
  { minRank: 11, maxRank: 25, cash: 100_000, xp: 250 },
  { minRank: 26, maxRank: 50, cash: 60_000, xp: 150 },
  { minRank: 51, maxRank: 100, cash: 40_000, xp: 100 },
  { minRank: 101, cash: 25_000, xp: 50 },
] as const;

export const WEEKLY_LEADERBOARD_BADGE_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;

export function weeklyLeaderboardRewardForRank(rank: number) {
  if (!Number.isInteger(rank) || rank < 1) return null;
  return WEEKLY_LEADERBOARD_REWARDS.find(
    (reward) => rank >= reward.minRank && (reward.maxRank === undefined || rank <= reward.maxRank),
  ) ?? null;
}

export function weeklyLeaderboardPoints(activity: {
  sales?: number;
  profit?: number;
  volume?: number;
  xp?: number;
}) {
  const sales = Math.max(0, Math.trunc(activity.sales ?? 0));
  const profit = Math.max(0, activity.profit ?? 0);
  const volume = Math.max(0, activity.volume ?? 0);
  const xp = Math.max(0, Math.trunc(activity.xp ?? 0));
  return (
    sales * 100
    + Math.min(200, Math.floor(profit / 100_000) * 5)
    + Math.min(100, Math.floor(volume / 1_000_000) * 5)
    + Math.min(200, Math.floor(xp / 10))
  );
}

export function weeklyRewardRangeLabel(reward: WeeklyLeaderboardReward) {
  if (reward.maxRank === undefined) return `${reward.minRank}+`;
  if (reward.minRank === reward.maxRank) return `${reward.minRank}.`;
  return `${reward.minRank}–${reward.maxRank}`;
}
