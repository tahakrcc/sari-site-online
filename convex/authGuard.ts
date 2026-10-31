import { internalMutation } from './functions';
import { v } from 'convex/values';

import { makeFunctionReference } from 'convex/server';

import { internalQuery } from './_generated/server';

// Kendini planlayan iş, üretilen `internal` API'sine bağlanırsa Convex tiplerinde
// döngüsel çıkarım oluşur; referans elle kurulur.
const cleanupRef = makeFunctionReference<'mutation', Record<string, never>, { deleted: number; isDone: boolean }>(
  'authGuard:cleanupExpired',
);

// Oturum açılmadan çağrılabilen kimlik yüzeylerinin (giriş, kayıt, hesap kurtarma)
// kaba kuvvete karşı korunması.
//
// Convex action'ında güvenilir istemci IP'si görülemediği için giriş sayaçları
// kullanıcı adı bazlıdır. Kayıt akışı, güvenilir kenarda doğrulanan tek kullanımlık
// insan kanıtına ek olarak yalnız çok yüksek dağıtım kapasite tavanları uygular.
// Politika bilinçli olarak "kilitleme" değil "üstel gecikme"dir: hesap kilitlenseydi
// bir saldırgan bildiği kullanıcı adlarına kasten yanlış şifre girerek gerçek
// oyuncuları oyundan kilitleyebilirdi. Gecikme ise yalnızca saldırganı yavaşlatır;
// doğru şifreyi bilen kullanıcı ilk denemesinde girer ve sayaç sıfırlanır.

// Varsayılan pencere. Çağıran farklı bir pencere verebilir; böylece aynı işlem
// dakikalık, saatlik ve günlük tavanlarla katmanlı olarak sınırlanabilir.
const DEFAULT_WINDOW_MS = 60_000;
// Üstel gecikme tabanı ve tavanı. 1sn, 2, 4, 8, 16, 32, 60, 60...
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;
// Gecikme kaçıncı başarısızlıktan sonra devreye girer (ilk hatalar cezasız).
const BACKOFF_AFTER_FAILURES = 2;
// Kayıtların temizlenmeden önce tutulacağı süre.
const RETENTION_MS = 24 * 60 * 60 * 1000;

export function backoffDelayMs(failures: number, maxDelayMs: number = BACKOFF_MAX_MS): number {
  if (failures <= BACKOFF_AFTER_FAILURES) return 0;
  const steps = failures - BACKOFF_AFTER_FAILURES - 1;
  return Math.min(maxDelayMs, BACKOFF_BASE_MS * 2 ** steps);
}

const attemptResult = v.object({
  allowed: v.boolean(),
  retryAfterMs: v.number(),
});

// İmzalı insan doğrulama kanıtını atomik olarak tüketir. Convex mutation'ları
// seri hale getirildiği için eşzamanlı iki istekten yalnızca biri insert eder.
export const consumeAuthProof = internalMutation({
  args: { proofId: v.string(), expiresAt: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    if (args.expiresAt <= now) return false;
    const existing = await ctx.db
      .query('consumedAuthProofs')
      .withIndex('by_proofId', (q) => q.eq('proofId', args.proofId))
      .unique();
    if (existing) return false;
    await ctx.db.insert('consumedAuthProofs', {
      proofId: args.proofId,
      expiresAt: args.expiresAt,
      consumedAt: now,
    });
    return true;
  },
});

export const challengeRequired = internalQuery({
  args: { key: v.string(), afterFailures: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('authAttempts')
      .withIndex('by_key', (q) => q.eq('key', args.key))
      .unique();
    return Boolean(existing && (
      existing.failures >= args.afterFailures
      || existing.nextAttemptAt > Date.now()
    ));
  },
});

// Denemeye izin verilip verilmediğini söyler ve pencere sayacını ilerletir.
// Reddedilen deneme sayacı ilerletmez; aksi hâlde bekleyen kullanıcı kendi
// gecikmesini sonsuza kadar uzatırdı.
export const beginAttempt = internalMutation({
  args: { key: v.string(), maxPerWindow: v.number(), windowMs: v.optional(v.number()) },
  returns: attemptResult,
  handler: async (ctx, args) => {
    const now = Date.now();
    const windowMs = args.windowMs ?? DEFAULT_WINDOW_MS;
    const existing = await ctx.db
      .query('authAttempts')
      .withIndex('by_key', (q) => q.eq('key', args.key))
      .unique();

    if (!existing) {
      await ctx.db.insert('authAttempts', {
        key: args.key,
        failures: 0,
        windowStart: now,
        windowCount: 1,
        nextAttemptAt: 0,
        updatedAt: now,
      });
      return { allowed: true, retryAfterMs: 0 };
    }

    if (existing.nextAttemptAt > now) {
      return { allowed: false, retryAfterMs: existing.nextAttemptAt - now };
    }

    const windowExpired = now - existing.windowStart >= windowMs;
    const windowCount = windowExpired ? 1 : existing.windowCount + 1;
    if (!windowExpired && windowCount > args.maxPerWindow) {
      const retryAfterMs = existing.windowStart + windowMs - now;
      return { allowed: false, retryAfterMs };
    }

    await ctx.db.patch(existing._id, {
      windowStart: windowExpired ? now : existing.windowStart,
      windowCount,
      updatedAt: now,
    });
    return { allowed: true, retryAfterMs: 0 };
  },
});

// Başarısız denemeyi işler ve bir sonraki denemenin ne zaman kabul edileceğini
// belirler. Dönen gecikme istemciye bildirilir.
export const recordFailure = internalMutation({
  args: { key: v.string(), maxDelayMs: v.optional(v.number()) },
  returns: v.object({ failures: v.number(), retryAfterMs: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query('authAttempts')
      .withIndex('by_key', (q) => q.eq('key', args.key))
      .unique();
    const failures = (existing?.failures ?? 0) + 1;
    const retryAfterMs = backoffDelayMs(failures, args.maxDelayMs);
    if (existing) {
      await ctx.db.patch(existing._id, {
        failures,
        nextAttemptAt: now + retryAfterMs,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('authAttempts', {
        key: args.key,
        failures,
        windowStart: now,
        windowCount: 1,
        nextAttemptAt: now + retryAfterMs,
        updatedAt: now,
      });
    }
    return { failures, retryAfterMs };
  },
});

// Başarılı doğrulama sayacı tamamen siler.
export const recordSuccess = internalMutation({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('authAttempts')
      .withIndex('by_key', (q) => q.eq('key', args.key))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});

// Eskimiş deneme ve hız sınırı kayıtlarını partiler hâlinde siler; iki tablo da
// aksi hâlde sınırsız büyürdü.
export const cleanupExpired = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ deleted: v.number(), isDone: v.boolean() }),
  handler: async (ctx) => {
    const threshold = Date.now() - RETENTION_MS;
    const attempts = await ctx.db
      .query('authAttempts')
      .withIndex('by_updatedAt', (q) => q.lt('updatedAt', threshold))
      .take(200);
    for (const row of attempts) await ctx.db.delete(row._id);

    const limits = await ctx.db
      .query('rateLimits')
      .withIndex('by_windowStart', (q) => q.lt('windowStart', threshold))
      .take(200);
    for (const row of limits) await ctx.db.delete(row._id);

    const proofs = await ctx.db
      .query('consumedAuthProofs')
      .withIndex('by_expiresAt', (q) => q.lt('expiresAt', Date.now()))
      .take(200);
    for (const row of proofs) await ctx.db.delete(row._id);

    const deleted = attempts.length + limits.length + proofs.length;
    const isDone = attempts.length < 200 && limits.length < 200 && proofs.length < 200;
    if (!isDone) await ctx.scheduler.runAfter(0, cleanupRef, {});
    return { deleted, isDone };
  },
});
