export const BP_LEVELS = 40;
export const BP_XP_PER_LEVEL = 100;
export const BP_DURATION_MS = 8 * 7 * 24 * 60 * 60 * 1000;
export const BP_ACTIVITY_XP = {
  dailyCheckIn: 50,
  dailyQuiz: 40,
  dailyDuel: 25,
  weeklyMission: 125,
} as const;

export type BpReward =
  | { kind: 'cash'; amount: number }
  | { kind: 'tk'; amount: number }
  | { kind: 'promotion'; amount: number }
  | { kind: 'chest'; tier: 'city' | 'garage' }
  | { kind: 'badge'; badgeId: string }
  | { kind: 'frame'; frameId: string };

const special: Record<number, BpReward[]> = {
  3: [{ kind: 'tk', amount: 5 }],
  5: [{ kind: 'badge', badgeId: 'bp-season-one' }],
  8: [{ kind: 'promotion', amount: 1 }],
  10: [{ kind: 'tk', amount: 10 }],
  13: [{ kind: 'tk', amount: 5 }],
  15: [{ kind: 'chest', tier: 'city' }],
  20: [{ kind: 'promotion', amount: 1 }],
  25: [{ kind: 'tk', amount: 10 }],
  30: [{ kind: 'chest', tier: 'garage' }, { kind: 'frame', frameId: 'bp-season-one' }],
  33: [{ kind: 'tk', amount: 5 }],
  35: [{ kind: 'tk', amount: 10 }],
  38: [{ kind: 'promotion', amount: 1 }],
  40: [{ kind: 'chest', tier: 'garage' }, { kind: 'tk', amount: 10 }],
};

export const BP_REWARDS: ReadonlyArray<{ level: number; rewards: BpReward[] }> = Array.from(
  { length: BP_LEVELS }, (_, index) => ({ level: index + 1, rewards: special[index + 1] ?? [{ kind: 'cash', amount: 30_000 }] }),
);

export function bpLevel(xp: number) {
  return Math.min(BP_LEVELS, Math.max(0, Math.floor(xp / BP_XP_PER_LEVEL)));
}

export function bpRewardsTotal() {
  return BP_REWARDS.flatMap(row => row.rewards).reduce((total, reward) => {
    if (reward.kind === 'cash') total.cash += reward.amount;
    if (reward.kind === 'tk') total.tk += reward.amount;
    if (reward.kind === 'promotion') total.promotion += reward.amount;
    return total;
  }, { cash: 0, tk: 0, promotion: 0 });
}
