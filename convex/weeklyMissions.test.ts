import { describe, expect, test } from 'vitest';

import { difficultyForPriorTrades, missionsForWeek, type WeeklyMissionDifficulty } from './weeklyMissions';
import { WEEKLY_MISSION_CASH_BUDGET } from '../shared/economyConfig';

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
    '%s missions fit the weekly cash budget',
    (difficulty) => {
      const totalCash = missionsForWeek(100, difficulty).reduce((sum, mission) => sum + mission.cash, 0);
      expect(totalCash).toBe(WEEKLY_MISSION_CASH_BUDGET[difficulty]);
    },
  );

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
