import { describe, expect, test } from 'vitest';

import { difficultyForPriorTrades, isMissionActiveAt, missionsForWeek, specialMissionForWeek, type WeeklyMissionDifficulty } from './weeklyMissions';
import { WEEKLY_MISSION_CASH_BUDGET, WEEKLY_MISSION_XP_BUDGET } from '../shared/economyConfig';

describe('weekly mission difficulty', () => {
  test.each([
    [0, 'starter'],
    [4, 'starter'],
    [5, 'developing'],
    [14, 'developing'],
    [15, 'experienced'],
    [39, 'experienced'],
    [40, 'expert'],
    [500, 'expert'],
  ] as const)('%i prior trades selects %s missions', (tradeCount, expected) => {
    expect(difficultyForPriorTrades(tradeCount).tier).toBe(expected);
  });

  test('starter missions stay focused on ordinary market activity', () => {
    const missions = missionsForWeek(100, 'starter');

    expect(missions).toHaveLength(4);
    expect(missions.find((mission) => mission.metric === 'buy')?.target).toBe(1);
    expect(missions.find((mission) => mission.metric === 'sell')?.target).toBe(1);
  });

  test('targets and total rewards grow with difficulty', () => {
    const starter = missionsForWeek(100, 'starter');
    const expert = missionsForWeek(100, 'expert');
    const total = (missions: typeof starter, field: 'cash' | 'xp') => missions.reduce((sum, mission) => sum + mission[field], 0);

    expect(total(expert, 'cash')).toBeGreaterThan(total(starter, 'cash'));
    expect(total(expert, 'xp')).toBeGreaterThan(total(starter, 'xp'));
    expect(expert.find((mission) => mission.metric === 'volume')!.target)
      .toBeGreaterThan(starter.find((mission) => mission.metric === 'volume')!.target);
  });

  test.each(['starter', 'developing', 'experienced', 'expert'] as const)(
    '%s missions fit the weekly cash and XP budgets',
    (difficulty) => {
      const totalCash = missionsForWeek(100, difficulty).reduce((sum, mission) => sum + mission.cash, 0);
      const totalXp = missionsForWeek(100, difficulty).reduce((sum, mission) => sum + mission.xp, 0);
      expect(totalCash).toBe(WEEKLY_MISSION_CASH_BUDGET[difficulty]);
      expect(totalXp).toBe(WEEKLY_MISSION_XP_BUDGET[difficulty]);
    },
  );

  test('exactly one special mission appears every week with a fixed window and promotion token', () => {
    const weekStart = Date.UTC(2026, 8, 7);
    const special = specialMissionForWeek(3006, 'developing', weekStart);

    expect(special).toMatchObject({
      special: true,
      metric: 'limitedTrade',
      target: 5,
      promotionHours: 3,
    });
    expect(special.availableFrom).toBe(weekStart + (4 * 24 + 15) * 60 * 60 * 1000);
    expect(special.expiresAt).toBe(weekStart + (7 * 24 - 3) * 60 * 60 * 1000);
    expect(specialMissionForWeek(3007, 'developing', weekStart)).toMatchObject({ special: true, metric: 'limitedBuy' });
    expect(specialMissionForWeek(3008, 'developing', weekStart)).toMatchObject({ special: true, metric: 'limitedSell' });
  });

  test('special mission theme rotates between trade, buy and sell challenges', () => {
    const weekStart = Date.UTC(2026, 8, 7);
    expect(specialMissionForWeek(3006, 'expert', weekStart).metric).toBe('limitedTrade');
    expect(specialMissionForWeek(3007, 'expert', weekStart).metric).toBe('limitedBuy');
    expect(specialMissionForWeek(3008, 'expert', weekStart).metric).toBe('limitedSell');
  });

  test('special mission targets grow substantially with the weekly difficulty tier', () => {
    const weekStart = Date.UTC(2026, 8, 7);
    const targets = (difficulty: WeeklyMissionDifficulty) => [3006, 3007, 3008]
      .map((weekKey) => specialMissionForWeek(weekKey, difficulty, weekStart).target);

    expect(targets('starter')).toEqual([3, 2, 2]);
    expect(targets('developing')).toEqual([5, 3, 3]);
    expect(targets('experienced')).toEqual([8, 4, 4]);
    expect(targets('expert')).toEqual([12, 6, 6]);
  });

  test('special mission can only be completed and claimed inside its server window', () => {
    const weekStart = Date.UTC(2026, 8, 7);
    const mission = specialMissionForWeek(3006, 'starter', weekStart);

    expect(isMissionActiveAt(mission, mission.availableFrom! - 1)).toBe(false);
    expect(isMissionActiveAt(mission, mission.availableFrom!)).toBe(true);
    expect(isMissionActiveAt(mission, mission.expiresAt! - 1)).toBe(true);
    expect(isMissionActiveAt(mission, mission.expiresAt!)).toBe(false);
  });

  test.each(['starter', 'developing', 'experienced', 'expert'] as const)(
    '%s missions rotate when the calendar week changes',
    (difficulty) => {
      const currentWeek = missionsForWeek(100, difficulty).map((mission) => mission.id);
      const nextWeek = missionsForWeek(101, difficulty).map((mission) => mission.id);

      expect(nextWeek).not.toEqual(currentWeek);
      expect(new Set(currentWeek).size).toBe(4);
      expect(new Set(nextWeek).size).toBe(4);
    },
  );

  test.each(['starter', 'developing', 'experienced', 'expert'] as const)(
    '%s missions stay stable during the same week',
    (difficulty: WeeklyMissionDifficulty) => {
      expect(missionsForWeek(2750, difficulty)).toEqual(missionsForWeek(2750, difficulty));
    },
  );
});
