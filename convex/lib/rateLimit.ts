import { MutationCtx } from '../_generated/server';
import { Id } from '../_generated/dataModel';

// Kaba, sabit-pencere hız sınırı. Aynı (oyuncu, aksiyon) için `windowMs` içinde
// en fazla `max` çağrıya izin verir. Spam/abuse'a karşı ucuz bir koruma (S4).
export async function checkRateLimit(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  action: string,
  max: number,
  windowMs: number,
) {
  const key = `${playerId}:${action}`;
  const now = Date.now();
  const existing = await ctx.db
    .query('rateLimits')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();

  if (!existing) {
    await ctx.db.insert('rateLimits', { key, count: 1, windowStart: now });
    return;
  }
  if (now - existing.windowStart >= windowMs) {
    await ctx.db.patch(existing._id, { count: 1, windowStart: now });
    return;
  }
  if (existing.count >= max) {
    throw new Error('Çok hızlı işlem yapıyorsunuz. Lütfen biraz sonra tekrar deneyin.');
  }
  await ctx.db.patch(existing._id, { count: existing.count + 1 });
}
