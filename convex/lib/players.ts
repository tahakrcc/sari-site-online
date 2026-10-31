import { QueryCtx, MutationCtx } from '../_generated/server';
import { Doc } from '../_generated/dataModel';
import { getAuthUserId } from '@convex-dev/auth/server';

// Girişli kullanıcının oyuncu profilini döndürür (yoksa null).
export async function currentPlayerIncludingDeletion(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  return ctx.db
    .query('players')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
}

// Normal uygulama akışları kapatılmış/silinmiş hesabı oturum açmış bir oyuncu
// olarak göremez. Hesap yaşam döngüsü ekranları açıkça üstteki ham yardımcıyı kullanır.
export async function currentPlayer(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'> | null> {
  const player = await currentPlayerIncludingDeletion(ctx);
  if (!player || player.deletionRequestedAt || player.accountStatus === 'deleted') return null;
  return player;
}

// A mutation can be initiated by an active seller while the other participant
// has just been suspended or entered deletion. Check every participant again
// in the settlement transaction; the background cleanup job is not a lock.
export function playerCanTrade(player: Doc<'players'>, now = Date.now()) {
  return !player.deletionRequestedAt
    && player.accountStatus !== 'deletion_pending'
    && player.accountStatus !== 'deleted'
    && !player.banPermanent
    && !(player.bannedUntil && player.bannedUntil > now);
}

export function assertPlayerCanTrade(player: Doc<'players'>) {
  if (player.deletionRequestedAt || player.accountStatus === 'deletion_pending' || player.accountStatus === 'deleted') {
    throw new Error('İşlem taraflarından birinin hesabı kapalı. İşlem tamamlanamaz.');
  }
  if (player.banPermanent || (player.bannedUntil && player.bannedUntil > Date.now())) {
    throw new Error('İşlem taraflarından birinin hesabı askıda. İşlem tamamlanamaz.');
  }
}

// Profil zorunluluğu — yoksa hata. Sadece okuma yapar; query'lerde de kullanılabilir.
export async function requirePlayer(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await currentPlayerIncludingDeletion(ctx);
  if (!player) throw new Error('Önce oyuncu profilinizi oluşturmalısınız.');
  if (player.deletionRequestedAt || player.accountStatus === 'deleted') {
    throw new Error('ACCOUNT_CLOSED: Bu hesap kapalıdır. Yalnızca hesap kurtarma veya çıkış işlemi yapılabilir.');
  }
  if (player.banPermanent || (player.bannedUntil && player.bannedUntil > Date.now())) {
    throw new Error(`Hesabınız askıya alınmıştır. Neden: ${player.banReason || 'Belirtilmedi'}`);
  }
  return player;
}
