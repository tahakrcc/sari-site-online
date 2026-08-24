import { Doc } from '../_generated/dataModel';

export function availableBalance(player: Doc<'players'>): number {
  return player.balance;
}
