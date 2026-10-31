import { isAdminRole } from './roles';

export const UNLIMITED_ECONOMY_USERNAME = 'admin_tk';
export const UNLIMITED_MONEY_VALUE = Number.MAX_SAFE_INTEGER;
export const UNLIMITED_PROMOTION_RIGHTS = Number.MAX_SAFE_INTEGER;

type EconomyPlayer = { username: string; role: string; unlimitedMoney?: boolean; unlimitedGarage?: boolean; unlimitedPromotions?: boolean };

export function hasUnlimitedEconomy(player: EconomyPlayer): boolean {
  // The web credential named `admin_tk` signs into the single owner player.
  // Keep the privilege on that owner identity even when the in-game username
  // is different (for example, an existing player promoted to owner).
  return player.role === 'owner'
    || (isAdminRole(player.role) && player.username.toLocaleLowerCase('tr-TR') === UNLIMITED_ECONOMY_USERNAME);
}

export function hasUnlimitedMoney(player: EconomyPlayer): boolean {
  return player.unlimitedMoney === true || hasUnlimitedEconomy(player);
}

export function hasUnlimitedGarage(player: EconomyPlayer): boolean {
  return player.unlimitedGarage === true || hasUnlimitedEconomy(player);
}

export function hasUnlimitedPromotions(player: EconomyPlayer): boolean {
  return player.unlimitedPromotions === true || hasUnlimitedEconomy(player);
}

export function isUnlimitedMoneyValue(value: number): boolean {
  return value >= UNLIMITED_MONEY_VALUE / 2;
}

export function isUnlimitedPromotionRights(value: number): boolean {
  return value >= UNLIMITED_PROMOTION_RIGHTS / 2;
}
