import { QueryCtx, MutationCtx } from '../_generated/server';
import { Doc } from '../_generated/dataModel';
import { getAuthUserId } from '@convex-dev/auth/server';

// Girişli kullanıcının oyuncu profilini döndürür (yoksa null).
export async function currentPlayer(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  return ctx.db
    .query('players')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
}

// Profil zorunluluğu — yoksa hata. Sadece okuma yapar; query'lerde de kullanılabilir.
export async function requirePlayer(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await currentPlayer(ctx);
  if (!player) throw new Error('Önce oyuncu profilinizi oluşturmalısınız.');
  return player;
}
