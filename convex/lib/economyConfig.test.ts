import { describe, expect, it } from 'vitest';

import {
  DAILY_REWARD_CASH,
  DAILY_REWARD_XP,
  GALLERY_CREATION_COST,
  GALLERY_WEEKLY_UPKEEP,
  STARTING_BALANCE,
} from '../../shared/economyConfig';

describe('economy configuration', () => {
  it('starts players with one million', () => {
    expect(STARTING_BALANCE).toBe(1_000_000);
  });

  it('caps the seven-day login rewards at the balanced weekly budget', () => {
    expect(DAILY_REWARD_CASH).toEqual([15_000, 20_000, 25_000, 35_000, 45_000, 60_000, 100_000]);
    expect(DAILY_REWARD_XP).toEqual([10, 15, 20, 25, 30, 40, 60]);
    expect(DAILY_REWARD_CASH.reduce((sum, cash) => sum + cash, 0)).toBe(300_000);
    expect(DAILY_REWARD_XP.reduce((sum, xp) => sum + xp, 0)).toBe(200);
  });

  it('keeps gallery cost and passive upkeep aligned with lower rewards', () => {
    expect(GALLERY_CREATION_COST).toBe(5_000_000);
    expect(GALLERY_WEEKLY_UPKEEP).toEqual({ 1: 10_000, 2: 25_000, 3: 50_000 });
  });
});
