import type { Doc } from '../_generated/dataModel';
import { isSystemUsername } from './systemAccounts';

// Eski profillerde accountStatus yoktur; silme isteği olmayan bu kayıtlar aktiftir.
export function isDirectoryEligiblePlayer(
  player: Pick<Doc<'players'>, 'role' | 'username' | 'accountStatus' | 'deletionRequestedAt'>,
): boolean {
  return player.role === 'player'
    && !isSystemUsername(player.username)
    && player.deletionRequestedAt === undefined
    && player.accountStatus !== 'deletion_pending'
    && player.accountStatus !== 'deleted';
}
