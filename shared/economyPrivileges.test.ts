import { describe, expect, it } from 'vitest';
import { hasUnlimitedGarage, hasUnlimitedMoney, hasUnlimitedPromotions } from './economyPrivileges';

describe('account-specific unlimited rights', () => {
  it('keeps money, garage, and promotions independent for a player', () => {
    const player = { username: 'tunahan', role: 'player', unlimitedMoney: true, unlimitedGarage: true };
    expect(hasUnlimitedMoney(player)).toBe(true);
    expect(hasUnlimitedGarage(player)).toBe(true);
    expect(hasUnlimitedPromotions(player)).toBe(false);
    expect(hasUnlimitedPromotions({ ...player, unlimitedPromotions: true })).toBe(true);
  });

  it('preserves existing owner privileges', () => {
    const owner = { username: 'owner', role: 'owner' };
    expect(hasUnlimitedMoney(owner)).toBe(true);
    expect(hasUnlimitedGarage(owner)).toBe(true);
    expect(hasUnlimitedPromotions(owner)).toBe(true);
  });
});
