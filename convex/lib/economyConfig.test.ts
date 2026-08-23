import { describe, expect, it } from 'vitest';

import {
  DAILY_REWARD_CASH,
  GALLERY_CREATION_COST,
  GALLERY_WEEKLY_UPKEEP,
  STARTING_BALANCE,
} from '../../shared/economyConfig';

describe('economy configuration', () => {
  it('starts players with one million', () => {
    expect(STARTING_BALANCE).toBe(1_000_000);
  });

  it('caps the seven-day login cash at 300 thousand', () => {
    expect(DAILY_REWARD_CASH.reduce((sum, cash) => sum + cash, 0)).toBe(300_000);
  });

  it('keeps gallery cost and passive upkeep aligned with lower rewards', () => {
    expect(GALLERY_CREATION_COST).toBe(500_000);
    expect(GALLERY_WEEKLY_UPKEEP).toEqual({ 1: 10_000, 2: 25_000, 3: 50_000 });
  });
});
