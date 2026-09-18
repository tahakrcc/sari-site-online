import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { getAuthSessionId } from '@convex-dev/auth/server';
import { requirePlayer } from './players';
import { isAdminRole } from '../../shared/roles';

export async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requireAdminRole(ctx);
  const sessionId = await getAuthSessionId(ctx);
  if (!sessionId) throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  const authSession = await ctx.db.get(sessionId);
  if (!authSession || authSession.userId !== player.userId) throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  const webSession = await ctx.db
    .query('adminWebSessions')
    .withIndex('by_session', (q) => q.eq('authSessionId', sessionId))
    .unique();
  if (!webSession || webSession.playerId !== player._id || webSession.active === false || webSession.verifiedUntil <= Date.now()) {
    throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  }
  return player;
}

// Mobil uygulamadaki destek ve yöneticiye özel görünür işlemler rol ile korunur.
// Web panelindeki güçlü yönetim işlemleri requireAdmin ile ikinci kodu da ister.
export async function requireAdminRole(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requirePlayer(ctx);
  if (!isAdminRole(player.role)) throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
  return player;
}

// Mobil yönetici oturumları destek ekranını doğrudan kullanabilir. Web panelinin
// kullanıcı adı/şifre oturumları ise ikinci doğrulama kodunu tamamlamadan destek
// verilerine erişemez.
export async function requireSupportAdmin(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requireAdminRole(ctx);
  const sessionId = await getAuthSessionId(ctx);
  if (!sessionId) throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  const portalSession = await ctx.db
    .query('adminPortalAuthSessions')
    .withIndex('by_session', (q) => q.eq('authSessionId', sessionId))
    .unique();
  if (portalSession && portalSession.userId === player.userId && portalSession.active !== false) {
    return requireAdmin(ctx);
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
