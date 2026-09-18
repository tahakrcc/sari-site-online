import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

// "Sistem" görünümlü rezerve kullanıcı adları. Bu adlara sahip oyuncu kayıtları
// gerçek oyuncu değildir (sistem pazarı/alıcı gibi) ve KULLANICIYA GÖRÜNMEZ:
// oyuncu rehberinde, aramada, liderlik tablosunda ve galeri listesinde listelenmez.
// Sunucu sorguları bu seti kullanarak filtreler.
export const SYSTEM_USERNAMES = ['sistempazari', 'sistem-pazari', 'sistem-alici', 'system-market'] as const;

const SET = new Set<string>(SYSTEM_USERNAMES);

export function isSystemUsername(username?: string | null): boolean {
  return username != null && SET.has(username);
}

// Sistem Pazarı adına gelen teklif, takas ve mesajları gerçek bir yönetici
// hesabına yönlendirir. Owner ana yönetici kabul edilir; yoksa ilk admin hesabı
// kullanılır. İndeksli ve tek kayıtla sınırlı olduğu için çağrı maliyeti sabittir.
export async function systemMarketAdmin(
  ctx: QueryCtx | MutationCtx,
): Promise<Doc<'players'> | null> {
  const owner = await ctx.db
    .query('players')
    .withIndex('by_role', (q) => q.eq('role', 'owner'))
    .first();
  if (owner) return owner;
  return ctx.db
    .query('players')
    .withIndex('by_role', (q) => q.eq('role', 'admin'))
    .first();
}
