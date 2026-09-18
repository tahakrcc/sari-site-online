import { v } from 'convex/values';

import { mutation } from './_generated/server';
import { internal } from './_generated/api';
import { isSystemUsername } from './lib/systemAccounts';
import { normalizeUsername, usernamePolicyError, usernameRegistrationError } from '../shared/usernamePolicy';

// Kayıt ekranı, hesap oluşturmayı denemeden önce kullanıcı adının boşta olup
// olmadığını sorar. Bu yüzey doğası gereği "bu kullanıcı adı var mı" sorusuna
// cevap verir; kimlik doğrulaması gerektiremediği için tek koruma hız sınırıdır.
// Sınır olmadan bu sorgu, kayıtlı kullanıcı adlarını toplu çıkarmak (enumeration)
// ve ardından şifre denemesi yapmak için kullanılabilirdi.
//
// Sorgu değil mutation olmasının nedeni budur: sayaç yazabilmek için.
// Kayıt ekranı bunu her tuş vuruşunda değil, yalnızca form gönderildiğinde çağırır.
const AVAILABILITY_MAX_PER_MINUTE = 6;

export const isUsernameAvailable = mutation({
  args: { username: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), available: v.boolean() }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args) => {
    const username = normalizeUsername(args.username);
    if (usernameRegistrationError(username) || isSystemUsername(username)) {
      return { ok: true as const, available: false };
    }

    const gate = await ctx.runMutation(internal.authGuard.beginAttempt, {
      key: `availability:${username}`,
      maxPerWindow: AVAILABILITY_MAX_PER_MINUTE,
    });
    if (!gate.allowed) {
      const seconds = Math.max(1, Math.ceil(gate.retryAfterMs / 1000));
      return { ok: false as const, error: `Çok fazla deneme yapıldı. ${seconds} saniye sonra tekrar deneyin.` };
    }

    const [account, player] = await Promise.all([
      ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q.eq('provider', 'password').eq('providerAccountId', username),
        )
        .unique(),
      ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', username)).unique(),
    ]);

    return { ok: true as const, available: account === null && player === null };
  },
});
