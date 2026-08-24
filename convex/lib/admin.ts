import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { getAuthSessionId } from '@convex-dev/auth/server';
import { requirePlayer } from './players';
import { isAdminRole } from '../../shared/roles';

export async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requirePlayer(ctx);
  if (!isAdminRole(player.role)) throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
  const sessionId = await getAuthSessionId(ctx);
  if (!sessionId) throw new Error('ADMIN_MFA_REQUIRED');
  const authSession = await ctx.db.get(sessionId);
  if (!authSession || authSession.userId !== player.userId) throw new Error('ADMIN_MFA_REQUIRED');
  const credential = await ctx.db
    .query('adminMfaCredentials')
    .withIndex('by_player', (q) => q.eq('playerId', player._id))
    .unique();
  if (!credential) throw new Error('ADMIN_MFA_ENROLLMENT_REQUIRED');
  const mfaSession = await ctx.db
    .query('adminMfaSessions')
    .withIndex('by_session', (q) => q.eq('authSessionId', sessionId))
    .unique();
  if (!mfaSession || mfaSession.playerId !== player._id || mfaSession.verifiedUntil <= Date.now()) {
    throw new Error('ADMIN_MFA_REQUIRED');
  }
  return player;
}

export async function requireOwner(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requireAdmin(ctx);
  if (player.role !== 'owner') throw new Error('Bu işlem yalnızca owner hesabına açıktır.');
  return player;
}

export async function recordAdminAction(
  ctx: MutationCtx,
  admin: Doc<'players'>,
  entry: {
    action: string;
    target?: Doc<'players'> | null;
    amount?: number;
    detail?: string;
    note?: string;
  },
) {
  await ctx.db.insert('adminActions', {
    adminId: admin._id,
    adminName: admin.displayName,
    action: entry.action,
    targetPlayerId: entry.target?._id,
    targetName: entry.target?.displayName,
    amount: entry.amount,
    detail: entry.detail?.slice(0, 240),
    note: entry.note?.trim().slice(0, 200) || undefined,
    createdAt: Date.now(),
  });
}
