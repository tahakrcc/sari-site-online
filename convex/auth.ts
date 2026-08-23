import { ConvexCredentials } from '@convex-dev/auth/providers/ConvexCredentials';
import { convexAuth, createAccount, retrieveAccount } from '@convex-dev/auth/server';
import { Scrypt } from 'lucia';

import { internal } from './_generated/api';
import { passwordPolicyError } from '../shared/passwordPolicy';
import { normalizeUsername, usernamePolicyError } from '../shared/usernamePolicy';
import { isSystemUsername } from './lib/systemAccounts';

// Password sağlayıcısı kimliği içeride `email` alanında saklar. Bu alan
// gerçek e-posta değil, normalize edilmiş ve benzersiz kullanıcı adıdır.
const PROVIDER = 'password';

// Kimlik yüzeylerinin pencere başına deneme sınırları.
const SIGN_IN_MAX_PER_MINUTE = 8;
const SIGN_UP_MAX_PER_MINUTE = 4;

// Kullanıcıya kullanıcı adının var olup olmadığını sızdırmayan tek mesaj.
const INVALID_CREDENTIALS = 'Kullanıcı adı veya şifre hatalı.';

function throttleMessage(retryAfterMs: number): string {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return `Çok fazla deneme yapıldı. ${seconds} saniye sonra tekrar deneyin.`;
}

function requireUsername(params: Partial<Record<string, unknown>>): string {
  const username = normalizeUsername(String(params.username ?? ''));
  const error = usernamePolicyError(username);
  if (error) throw new Error(error);
  if (isSystemUsername(username)) throw new Error('Bu kullanıcı adı kullanılamaz.');
  return username;
}

function requirePassword(params: Partial<Record<string, unknown>>, key = 'password'): string {
  const value = params[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(INVALID_CREDENTIALS);
  return value;
}

// Kendi kimlik doğrulama sağlayıcımız. Hazır `Password` sağlayıcısı yerine
// `ConvexCredentials` kullanılır; çünkü kaba kuvvet koruması yalnızca burada,
// doğrulamanın yapıldığı noktada uygulanabilir. Şifre özetleme yöntemi
// (Scrypt) `Password` sağlayıcısının varsayılanıyla birebir aynıdır; mevcut
// hesapların şifreleri değişmeden çalışmaya devam eder.
const PasswordWithThrottle = ConvexCredentials({
  id: PROVIDER,
  authorize: async (params, ctx) => {
    const flow = params.flow;

    if (flow === 'signUp') {
      const username = requireUsername(params);
      const password = requirePassword(params);
      const key = `signup:${username}`;
      const gate = await ctx.runMutation(internal.authGuard.beginAttempt, { key, maxPerWindow: SIGN_UP_MAX_PER_MINUTE });
      if (!gate.allowed) throw new Error(throttleMessage(gate.retryAfterMs));

      const policyError = passwordPolicyError(password);
      if (policyError) throw new Error(policyError);

      try {
        const created = await createAccount(ctx, {
          provider: PROVIDER,
          account: { id: username, secret: password },
          profile: { email: username },
          shouldLinkViaEmail: false,
          shouldLinkViaPhone: false,
        });
        await ctx.runMutation(internal.authGuard.recordSuccess, { key });
        return { userId: created.user._id };
      } catch (error) {
        await ctx.runMutation(internal.authGuard.recordFailure, { key });
        throw error;
      }
    }

    if (flow === 'signIn') {
      const username = requireUsername(params);
      const password = requirePassword(params);
      const key = `signin:${username}`;
      const gate = await ctx.runMutation(internal.authGuard.beginAttempt, { key, maxPerWindow: SIGN_IN_MAX_PER_MINUTE });
      if (!gate.allowed) throw new Error(throttleMessage(gate.retryAfterMs));

      let retrieved: Awaited<ReturnType<typeof retrieveAccount>> | null = null;
      try {
        retrieved = await retrieveAccount(ctx, {
          provider: PROVIDER,
          account: { id: username, secret: password },
        });
      } catch {
        retrieved = null;
      }
      if (retrieved === null) {
        const failure = await ctx.runMutation(internal.authGuard.recordFailure, { key });
        throw new Error(failure.retryAfterMs > 0 ? throttleMessage(failure.retryAfterMs) : INVALID_CREDENTIALS);
      }
      await ctx.runMutation(internal.authGuard.recordSuccess, { key });
      return { userId: retrieved.user._id };
    }

    throw new Error('Desteklenmeyen giriş akışı.');
  },
  crypto: {
    async hashSecret(password: string) {
      return await new Scrypt().hash(password);
    },
    async verifySecret(password: string, hash: string) {
      return await new Scrypt().verify(hash, password);
    },
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [PasswordWithThrottle],
});
