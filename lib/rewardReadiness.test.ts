import { describe, expect, it } from 'vitest';
import { claimableBattlePassCount, claimableMissionCount } from './rewardReadiness';

describe('reward readiness', () => {
  it('counts only unlocked, unclaimed Battle Pass levels', () => {
    expect(claimableBattlePassCount({ active: true, level: 4, claimedLevels: [1, 3] })).toBe(2);
    expect(claimableBattlePassCount({ active: true, level: 40, claimedLevels: Array.from({ length: 39 }, (_, index) => index + 1) })).toBe(1);
    expect(claimableBattlePassCount({ active: false, level: 4, claimedLevels: [] })).toBe(0);
    expect(claimableBattlePassCount(null)).toBe(0);
  });

  it('counts completed missions only until their reward is claimed', () => {
    expect(claimableMissionCount({ missions: [
      { completed: true, claimed: false },
      { completed: true, claimed: true },
      { completed: false, claimed: false },
    ] })).toBe(1);
    expect(claimableMissionCount(undefined)).toBe(0);
  });
});
