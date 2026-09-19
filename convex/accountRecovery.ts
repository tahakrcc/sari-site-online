import { v } from 'convex/values';
import { Scrypt } from 'lucia';
import {
  getAuthUserId,
  invalidateSessions,
  modifyAccountCredentials,
  retrieveAccount,
} from '@convex-dev/auth/server';

import { action, env, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { passwordPolicyError } from '../shared/passwordPolicy';
import { normalizeUsername, usernamePolicyError } from '../shared/usernamePolicy';
import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  formatRecoveryCode,
  normalizeRecoveryCode,
  recoveryCodeFormatError,
} from '../shared/recoveryCode';
import { isSystemUsername } from './lib/systemAccounts';
import { canSkipSignupProof } from '../shared/signupEnvironment';
import {
  AUTH_CHALLENGE_REQUIRED,
  INVALID_AUTH_PROOF,
  verifiedAuthProof,
} from './lib/authProof';

// Hesap kurtarma. Projede e-posta sağlayıcısı yoktur; şifresini unutan oyuncunun
// hesabını kurtarabilmesi için kayıt anında bir kez gösterilen, tek kullanımlık
// bir kurtarma kodu üretilir. Kodun kendisi hiçbir yerde saklanmaz — yalnızca
// Scrypt özeti tutulur, tıpkı şifre gibi.
const PROVIDER = 'password';
// Kurtarma kodu tahmin edilmeye çalışılabilir. Kod 100 bit entropili olduğu için
// tahmin matematiksel olarak zaten imkânsızdır; buna rağmen deneme hızı katmanlı
// olarak sınırlanır: dakikalık pencere anlık saldırıyı, saatlik ve günlük tavanlar
// ise "sabırlı" saldırganı durdurur. Ayrıca gecikme tavanı girişe göre daha uzundur
// (5 dk): kurtarma kodu kopyala-yapıştır ile girilir, meşru kullanıcı ilk denemede
// başarılı olur.
const RECOVERY_MAX_PER_MINUTE = 5;
const RECOVERY_BACKOFF_MAX_MS = 5 * 60 * 1000;
const RECOVERY_WINDOWS = [
  { suffix: '', windowMs: 60 * 1000, max: RECOVERY_MAX_PER_MINUTE },
  { suffix: ':hour', windowMs: 60 * 60 * 1000, max: 20 },
  { suffix: ':day', windowMs: 24 * 60 * 60 * 1000, max: 50 },
] as const;
// Bu eşiği aşan başarısız denemede hesap sahibine uyarı bildirimi yazılır.
const RECOVERY_ALERT_AFTER_FAILURES = 5;
const RECOVERY_CHALLENGE_AFTER_FAILURES = 3;
// Kullanıcı adının var olup olmadığını sızdırmayan tek mesaj.
const INVALID_RECOVERY = 'Kullanıcı adı veya kurtarma kodu hatalı.';

type AttemptGate = { allowed: boolean; retryAfterMs: number };
type AttemptFailure = { failures: number; retryAfterMs: number };
type RecoveryResult =
  | { ok: true; recoveryCode: string }
  | { ok: false; error: string };

function throttleMessage(retryAfterMs: number): string {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return `Çok fazla deneme yapıldı. ${seconds} saniye sonra tekrar deneyin.`;
}

// Kriptografik olarak güvenli kod üretimi. Modulo sapması olmaması için
// alfabe uzunluğu 32'dir ve her bayttan yalnızca 5 bit kullanılır.
function generateRecoveryCode(): string {
  const bytes = new Uint8Array(RECOVERY_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = '';
  for (const byte of bytes) code += RECOVERY_CODE_ALPHABET[byte & 31];
  return code;
}

// ————————————————————— İstemciye açık yüzeyler —————————————————————

// Oyuncunun kurtarma kodu var mı? Açılışta zorunlu kod ekranını tetikler.
export const status = query({
  args: {},
  returns: v.union(v.object({ hasRecoveryCode: v.boolean() }), v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const row = await ctx.db
      .query('accountRecoveryCodes')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    return { hasRecoveryCode: Boolean(row && row.usedAt === undefined) };
  },
});

// Kodu olmayan oyuncu için kod üretir ve BİR KEZ döndürür. Kod zaten varsa
// yenisini üretmez: aksi hâlde oturumu ele geçiren biri sessizce yeni kod alıp
// kalıcı erişim sağlayabilirdi. Kaybedilen kod `regenerate` ile, mevcut şifre
// doğrulanarak yenilenir.
export const ensureCode = action({
  args: {},
  returns: v.union(
    v.object({ ok: v.literal(true), recoveryCode: v.string() }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx): Promise<RecoveryResult> => {
    const identity: { userId: Id<'users'>; username: string; hasCode: boolean } | null =
      await ctx.runQuery(internal.accountRecoveryStore.currentUserIdentity, {});
    if (!identity) return { ok: false as const, error: 'Oturum bulunamadı.' };
    if (identity.hasCode) return { ok: false as const, error: 'Hesabınızda zaten bir kurtarma kodu var.' };
    const code = generateRecoveryCode();
    const codeHash = await new Scrypt().hash(code);
    await ctx.runMutation(internal.accountRecoveryStore.replaceCode, { userId: identity.userId, codeHash });
    return { ok: true as const, recoveryCode: formatRecoveryCode(code) };
  },
});

// Kodunu kaybeden oyuncu, mevcut şifresini doğrulayarak yeni kod alır.
export const regenerate = action({
  args: {
    currentPassword: v.string(),
    authNonce: v.optional(v.string()),
    authProof: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), recoveryCode: v.string() }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args): Promise<RecoveryResult> => {
    const identity: { userId: Id<'users'>; username: string; hasCode: boolean } | null =
      await ctx.runQuery(internal.accountRecoveryStore.currentUserIdentity, {});
    if (!identity) return { ok: false as const, error: 'Oturum bulunamadı.' };

    const key = `recovery-regenerate:${identity.username}`;
    const challengeRequired: boolean = await ctx.runQuery(internal.authGuard.challengeRequired, {
      key,
      afterFailures: RECOVERY_CHALLENGE_AFTER_FAILURES,
    });
    const skipChallenge = canSkipSignupProof(env.LOCAL_SIGNUP_WITHOUT_PROOF, env.CONVEX_CLOUD_URL);
    if (challengeRequired && !skipChallenge) {
      if (!args.authProof) return { ok: false as const, error: AUTH_CHALLENGE_REQUIRED };
      try {
        const authProof = await verifiedAuthProof(args, 'recovery-regenerate');
        const consumed: boolean = await ctx.runMutation(internal.authGuard.consumeAuthProof, authProof);
        if (!consumed) return { ok: false as const, error: INVALID_AUTH_PROOF };
      } catch {
        return { ok: false as const, error: INVALID_AUTH_PROOF };
      }
    }

    try {
      const retrieved = await retrieveAccount(ctx, {
        provider: PROVIDER,
        account: { id: identity.username, secret: args.currentPassword },
      });
      if (retrieved === null) throw new Error('invalid');
    } catch {
      const gate: AttemptGate = await ctx.runMutation(internal.authGuard.beginAttempt, { key, maxPerWindow: RECOVERY_MAX_PER_MINUTE });
      if (!gate.allowed) return { ok: false as const, error: throttleMessage(gate.retryAfterMs) };
      const failure: AttemptFailure = await ctx.runMutation(internal.authGuard.recordFailure, { key });
      return {
        ok: false as const,
        error: failure.retryAfterMs > 0 ? throttleMessage(failure.retryAfterMs) : 'Mevcut şifre yanlış.',
      };
    }
    await ctx.runMutation(internal.authGuard.recordSuccess, { key });

    const code = generateRecoveryCode();
    const codeHash = await new Scrypt().hash(code);
    await ctx.runMutation(internal.accountRecoveryStore.replaceCode, { userId: identity.userId, codeHash });
    return { ok: true as const, recoveryCode: formatRecoveryCode(code) };
  },
});

// Şifresini unutan oyuncunun kurtarma akışı. Oturum gerektirmez.
// Başarılı olduğunda: şifre değişir, TÜM oturumlar kapatılır (hesap ele
// geçirilmişse saldırgan da düşer) ve tek kullanımlık kodun yerine yenisi verilir.
export const resetPasswordWithCode = action({
  args: {
    username: v.string(),
    recoveryCode: v.string(),
    newPassword: v.string(),
    authNonce: v.optional(v.string()),
    authProof: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), recoveryCode: v.string() }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args): Promise<RecoveryResult> => {
    const username = normalizeUsername(args.username);
    const usernameError = usernamePolicyError(username);
    if (usernameError) return { ok: false as const, error: usernameError };
    if (isSystemUsername(username)) return { ok: false as const, error: INVALID_RECOVERY };

    const formatError = recoveryCodeFormatError(args.recoveryCode);
    if (formatError) return { ok: false as const, error: formatError };

    const policyError = passwordPolicyError(args.newPassword);
    if (policyError) return { ok: false as const, error: policyError };

    const key = `recovery:${username}`;
    // Eşik aşıldığında insan doğrulamasını kullanıcı/veritabanı sorgularından ve
    // özellikle pahalı Scrypt doğrulamasından önce isteriz. Böylece geçerli kod
    // sahibi kilitlenmezken otomatik saldırgan sınırsız CPU işi üretemez.
    const challengeRequired: boolean = await ctx.runQuery(internal.authGuard.challengeRequired, {
      key,
      afterFailures: RECOVERY_CHALLENGE_AFTER_FAILURES,
    });
    const skipChallenge = canSkipSignupProof(env.LOCAL_SIGNUP_WITHOUT_PROOF, env.CONVEX_CLOUD_URL);
    if (challengeRequired && !skipChallenge) {
      if (!args.authProof) return { ok: false as const, error: AUTH_CHALLENGE_REQUIRED };
      try {
        const authProof = await verifiedAuthProof(args, 'recovery');
        const consumed: boolean = await ctx.runMutation(internal.authGuard.consumeAuthProof, authProof);
        if (!consumed) return { ok: false as const, error: INVALID_AUTH_PROOF };
      } catch {
        return { ok: false as const, error: INVALID_AUTH_PROOF };
      }
    }
    const fail = async (): Promise<RecoveryResult> => {
      // Tavanlar yalnız başarısız bir kod doğrulandıktan sonra uygulanır. Geçerli
      // kurtarma kodu saldırganın oluşturduğu sayaç yüzünden engellenemez.
      for (const window of RECOVERY_WINDOWS) {
        const gate: AttemptGate = await ctx.runMutation(internal.authGuard.beginAttempt, {
          key: `${key}${window.suffix}`,
          maxPerWindow: window.max,
          windowMs: window.windowMs,
        });
        if (!gate.allowed) return { ok: false as const, error: throttleMessage(gate.retryAfterMs) };
      }
      const failure: AttemptFailure = await ctx.runMutation(internal.authGuard.recordFailure, {
        key,
        maxDelayMs: RECOVERY_BACKOFF_MAX_MS,
      });
      // Hesap sahibi, birinin kurtarma kodunu denediğini görebilmelidir.
      if (failure.failures === RECOVERY_ALERT_AFTER_FAILURES) {
        await ctx.runMutation(internal.accountRecoveryStore.notifyFailedAttempts, { username });
      }
      return {
        ok: false as const,
        error: failure.retryAfterMs > 0 ? throttleMessage(failure.retryAfterMs) : INVALID_RECOVERY,
      };
    };

    const userId: Id<'users'> | null = await ctx.runQuery(internal.accountRecoveryStore.userIdForUsername, { username });
    if (!userId) return await fail();

    const codeHash: string | null = await ctx.runQuery(internal.accountRecoveryStore.storedCodeHash, { userId });
    if (!codeHash) return await fail();

    const normalized = normalizeRecoveryCode(args.recoveryCode);
    const matches = await new Scrypt().verify(codeHash, normalized);
    if (!matches) return await fail();

    // Bir sonraki kodu tüketme kilidinden önce hazırla; böylece kritik pencere
    // yalnızca hesap parolasını değiştirmek için gereken süre kadar açık kalır.
    const nextCode = generateRecoveryCode();
    const nextHash = await new Scrypt().hash(nextCode);
    const consumptionToken = crypto.randomUUID();
    const consumed: boolean = await ctx.runMutation(internal.accountRecoveryStore.consumeVerifiedCode, {
      userId,
      expectedCodeHash: codeHash,
      consumptionToken,
      now: Date.now(),
    });
    if (!consumed) return await fail();

    await modifyAccountCredentials(ctx, {
      provider: PROVIDER,
      account: { id: username, secret: args.newPassword },
    });
    // Kurtarma, hesabın ele geçirildiği durumda da kullanılır: eski oturumların
    // hepsi düşmelidir.
    await invalidateSessions(ctx, { userId });
    for (const window of RECOVERY_WINDOWS) {
      await ctx.runMutation(internal.authGuard.recordSuccess, { key: `${key}${window.suffix}` });
    }
    // Giriş denemesi sayacı da sıfırlanır; kullanıcı yeni şifresiyle beklemeden girer.
    await ctx.runMutation(internal.authGuard.recordSuccess, { key: `signin:${username}` });
    await ctx.runMutation(internal.accountRecoveryStore.notifyPasswordReset, { username });

    const replaced: boolean = await ctx.runMutation(internal.accountRecoveryStore.replaceConsumedCode, {
      userId,
      consumptionToken,
      codeHash: nextHash,
    });
    if (!replaced) throw new Error('Kurtarma kodu güvenli biçimde yenilenemedi.');
    return { ok: true as const, recoveryCode: formatRecoveryCode(nextCode) };
  },
});
