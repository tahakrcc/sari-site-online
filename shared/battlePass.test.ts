import { describe, expect, it } from 'vitest';
import { BP_ACTIVITY_XP, BP_DURATION_MS, BP_LEVELS, BP_REWARDS, BP_XP_PER_LEVEL, bpLevel } from './battlePass';

describe('Battle Pass season balance', () => {
  it('can be completed in eight weeks with four active days per week and one missed weekly mission', () => {
    const weeks = BP_DURATION_MS / (7 * 24 * 60 * 60 * 1000);
    const seasonXp = weeks * 4 * (BP_ACTIVITY_XP.dailyCheckIn + BP_ACTIVITY_XP.dailyQuiz + BP_ACTIVITY_XP.dailyDuel)
      + (weeks - 1) * BP_ACTIVITY_XP.weeklyMission;
    expect(seasonXp).toBe(4555);
    expect(seasonXp).toBeGreaterThanOrEqual(BP_LEVELS * BP_XP_PER_LEVEL);
    expect(bpLevel(seasonXp)).toBe(BP_LEVELS);
  });

  it('keeps the first 30 rewards and adds ten claimable levels', () => {
    expect(BP_LEVELS).toBe(40);
    expect(BP_REWARDS).toHaveLength(40);
    expect(BP_REWARDS[29].rewards).toEqual([{ kind: 'chest', tier: 'garage' }, { kind: 'frame', frameId: 'bp-season-one' }]);
    expect(BP_REWARDS[39].rewards).toEqual([{ kind: 'chest', tier: 'garage' }, { kind: 'tk', amount: 10 }]);
    expect(bpLevel(3000)).toBe(30);
    expect(bpLevel(4000)).toBe(40);
    expect(bpLevel(5000)).toBe(40);
  });

  it('daily check-ins alone do not complete the season', () => {
    const days = BP_DURATION_MS / (24 * 60 * 60 * 1000);
    expect(bpLevel(days * BP_ACTIVITY_XP.dailyCheckIn)).toBeLessThan(BP_LEVELS);
  });
});
