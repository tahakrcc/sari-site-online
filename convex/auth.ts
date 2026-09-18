import { ConvexCredentials } from '@convex-dev/auth/providers/ConvexCredentials';
import { convexAuth, createAccount, retrieveAccount } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { Scrypt } from 'lucia';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { env, internalQuery } from './_generated/server';
import { passwordPolicyError } from '../shared/passwordPolicy';
import { canSkipSignupProof } from '../shared/signupEnvironment';
import { normalizeUsername, usernamePolicyError } from '../shared/usernamePolicy';
import { isSystemUsername } from './lib/systemAccounts';

// Password sağlayıcısı kimliği içeride `email` alanında saklar. Bu alan
// gerçek e-posta değil, normalize edilmiş ve benzersiz kullanıcı adıdır.
const PROVIDER = 'password';

// Kimlik yüzeylerinin pencere başına deneme sınırları.
const SIGN_IN_MAX_PER_MINUTE = 8;
const SIGN_UP_MAX_PER_MINUTE = 4;
const SIGNUP_PROOF_MAX_AGE_MS = 10 * 60 * 1000;
const INVALID_SIGNUP_PROOF = 'Kayıt güvenlik doğrulaması geçersiz veya süresi dolmuş.';
// İnsan doğrulaması birincil kontroldür. Bu çok yüksek ortak tavanlar yalnızca
// doğrulama sağlayıcısındaki olağanüstü bir kötüye kullanım dalgasına karşı
// acil sigortadır; normal trafik veya birkaç saldırgan isteği kaydı kapatamaz.
const GLOBAL_SIGN_UP_WINDOWS = [
  { key: 'signup:global:minute', windowMs: 60 * 1000, max: 500 },
  { key: 'signup:global:hour', windowMs: 60 * 60 * 1000, max: 5_000 },
  { key: 'signup:global:day', windowMs: 24 * 60 * 60 * 1000, max: 20_000 },
] as const;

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

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/gu, '+').replace(/_/gu, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function verifiedSignupProof(params: Partial<Record<string, unknown>>) {
  const proof = typeof params.signupProof === 'string' ? params.signupProof : '';
  const nonce = typeof params.signupNonce === 'string' ? params.signupNonce : '';
  const secret = env.SIGNUP_PROOF_SECRET;
  if (!secret || secret.length < 32 || !/^[a-f0-9-]{36}$/iu.test(nonce)) throw new Error(INVALID_SIGNUP_PROOF);
  const parts = proof.split('.');
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_-]+$/u.test(part))) throw new Error(INVALID_SIGNUP_PROOF);

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const validSignature = await crypto.subtle.verify(
      'HMAC',
      key,
      decodeBase64Url(parts[1]),
      new TextEncoder().encode(parts[0]),
    );
    if (!validSignature) throw new Error(INVALID_SIGNUP_PROOF);
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as Record<string, unknown>;
    const now = Date.now();
    if (payload.v !== 1 || typeof payload.jti !== 'string' || !/^[a-f0-9-]{36}$/iu.test(payload.jti)
      || payload.nonce !== nonce || typeof payload.exp !== 'number' || payload.exp <= now
      || payload.exp > now + SIGNUP_PROOF_MAX_AGE_MS) throw new Error(INVALID_SIGNUP_PROOF);
    return { proofId: payload.jti, expiresAt: payload.exp };
  } catch {
    throw new Error(INVALID_SIGNUP_PROOF);
  }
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

      const skipProof = canSkipSignupProof(env.LOCAL_SIGNUP_WITHOUT_PROOF, env.CONVEX_CLOUD_URL);
      if (!skipProof) {
        const signupProof = await verifiedSignupProof(params);
        const proofGate = await ctx.runMutation(internal.authGuard.beginAttempt, {
          key: `signup-proof:${signupProof.proofId}`,
          maxPerWindow: 1,
          windowMs: Math.max(1, signupProof.expiresAt - Date.now()),
        });
        if (!proofGate.allowed) throw new Error(INVALID_SIGNUP_PROOF);
      }

      for (const window of GLOBAL_SIGN_UP_WINDOWS) {
        const globalGate = await ctx.runMutation(internal.authGuard.beginAttempt, {
          key: window.key,
          maxPerWindow: window.max,
          windowMs: window.windowMs,
        });
        if (!globalGate.allowed) throw new Error(throttleMessage(globalGate.retryAfterMs));
      }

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
      const suspension: { blocked: boolean; permanent: boolean; bannedUntil?: number; reason?: string } = await ctx.runMutation(
        internal.adminPanel.releaseExpiredBanForSignIn,
        { userId: retrieved.user._id },
      );
      if (suspension.blocked) {
        const until = suspension.permanent ? 'permanent' : String(suspension.bannedUntil ?? 0);
        throw new Error(`ACCOUNT_SUSPENDED|${until}|${encodeURIComponent(suspension.reason ?? 'Belirtilmedi')}`);
      }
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

// Web yönetim paneli, oyuncu şifresinden bağımsız bir kimlik bilgisi kullanır.
// Kullanıcı adı ve Scrypt özeti yalnızca Convex ortam değişkenlerinde tutulur.
const AdminPortalCredentials = ConvexCredentials({
  id: 'admin-portal',
  authorize: async (params, ctx) => {
    if (params.flow !== 'signIn') throw new Error(INVALID_CREDENTIALS);
    const username = normalizeUsername(String(params.username ?? ''));
    const password = requirePassword(params);
    const expectedUsername = env.ADMIN_PORTAL_USERNAME;
    const passwordHash = env.ADMIN_PORTAL_PASSWORD_HASH;
    const key = `admin-portal:${username}`;
    const gate = await ctx.runMutation(internal.authGuard.beginAttempt, { key, maxPerWindow: SIGN_IN_MAX_PER_MINUTE });
    if (!gate.allowed) throw new Error(throttleMessage(gate.retryAfterMs));

    let valid = false;
    if (expectedUsername && passwordHash && username === normalizeUsername(expectedUsername)) {
      try {
        valid = await new Scrypt().verify(passwordHash, password);
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      const failure = await ctx.runMutation(internal.authGuard.recordFailure, { key });
      throw new Error(failure.retryAfterMs > 0 ? throttleMessage(failure.retryAfterMs) : INVALID_CREDENTIALS);
    }

    const owner: { userId: Id<'users'> } | null = await ctx.runQuery(internal.auth.adminPortalOwner, {});
    if (!owner) throw new Error('Yönetici hesabı yapılandırılmadı.');
    await ctx.runMutation(internal.authGuard.recordSuccess, { key });
    // Oturumu burada oluşturup kaynağını atomik olarak işaretliyoruz. Sonradan
    // istemciden gelen bir "ben webim/mobilim" alanına güvenilmiyor.
    const sessionId: Id<'authSessions'> = await ctx.runMutation(
      internal.adminPortalSessions.create,
      { userId: owner.userId },
    );
    return { userId: owner.userId, sessionId };
  },
  crypto: {
    async hashSecret(password: string) { return await new Scrypt().hash(password); },
    async verifySecret(password: string, hash: string) { return await new Scrypt().verify(hash, password); },
  },
});

export const adminPortalOwner = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({ userId: v.id('users') })),
  handler: async (ctx) => {
    const owners = await ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'owner')).take(2);
    return owners.length === 1 ? { userId: owners[0].userId } : null;
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [PasswordWithThrottle, AdminPortalCredentials],
});
