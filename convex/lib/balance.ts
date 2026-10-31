import { Doc } from '../_generated/dataModel';
import { hasUnlimitedMoney, UNLIMITED_MONEY_VALUE } from '../../shared/economyPrivileges';

export function availableBalance(player: Doc<'players'>): number {
  return hasUnlimitedMoney(player) ? UNLIMITED_MONEY_VALUE : player.balance;
}
