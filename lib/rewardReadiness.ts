import { BP_REWARDS } from '@/shared/battlePass';

type BattlePassState = {
  active: boolean;
  level: number;
  claimedLevels: number[];
};

type MissionState = {
  missions: { completed: boolean; claimed: boolean }[];
};

export function claimableBattlePassCount(state: BattlePassState | null | undefined): number {
  if (!state?.active) return 0;
  const claimed = new Set(state.claimedLevels);
  return BP_REWARDS.filter(({ level }) => level <= state.level && !claimed.has(level)).length;
}

export function claimableMissionCount(state: MissionState | null | undefined): number {
  return state?.missions.filter(({ completed, claimed }) => completed && !claimed).length ?? 0;
}
