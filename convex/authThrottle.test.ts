import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { internal } from './_generated/api';
import { modules } from './test.setup';
import { backoffDelayMs } from './authGuard';

describe('kimlik doğrulama kaba kuvvet koruması', () => {
  it('ilk hatalar cezasız, sonrakiler üstel gecikmeli ve tavanlı', () => {
    expect(backoffDelayMs(1)).toBe(0);
    expect(backoffDelayMs(2)).toBe(0);
    expect(backoffDelayMs(3)).toBe(1_000);
    expect(backoffDelayMs(4)).toBe(2_000);
    expect(backoffDelayMs(5)).toBe(4_000);
    expect(backoffDelayMs(12)).toBe(60_000);
    // Tavan aşılmaz: hesap hiçbir zaman kalıcı olarak kilitlenmez.
    expect(backoffDelayMs(1_000)).toBe(60_000);
  });

  it('pencere içinde sınırı aşan denemeyi reddeder', async () => {
    const t = convexTest(schema, modules);
    const key = 'signin:hedef';
    const results = [];
    for (let attempt = 0; attempt < 10; attempt += 1) {
      results.push(await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 }));
    }
    expect(results.filter((result) => result.allowed).length).toBe(8);
    expect(results[9].allowed).toBe(false);
    expect(results[9].retryAfterMs).toBeGreaterThan(0);
  });

  it('başarısızlık gecikme uygular, başarı sayacı tamamen siler', async () => {
    const t = convexTest(schema, modules);
    const key = 'signin:kurban';
    await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await t.mutation(internal.authGuard.recordFailure, { key });
    }
    const blocked = await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    expect(blocked.allowed).toBe(false);

    await t.mutation(internal.authGuard.recordSuccess, { key });
    const rows = await t.run((ctx) => ctx.db.query('authAttempts').collect());
    expect(rows).toHaveLength(0);

    // Doğru şifreyi bilen kullanıcı beklemeden girer.
    const afterSuccess = await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    expect(afterSuccess.allowed).toBe(true);
  });

  it('reddedilen deneme sayacı ilerletmez (bekleyen kullanıcı kendini kilitleyemez)', async () => {
    const t = convexTest(schema, modules);
    const key = 'signin:sabirli';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    }
    const first = await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    const second = await t.mutation(internal.authGuard.beginAttempt, { key, maxPerWindow: 8 });
    expect(first.allowed).toBe(false);
    expect(second.allowed).toBe(false);
    // İkinci reddin bekleme süresi birinciden uzun değil.
    expect(second.retryAfterMs).toBeLessThanOrEqual(first.retryAfterMs);
  });

  it('eskimiş sayaçları temizler', async () => {
    const t = convexTest(schema, modules);
    const old = Date.now() - 48 * 60 * 60 * 1000;
    await t.run(async (ctx) => {
      await ctx.db.insert('authAttempts', { key: 'signin:eski', failures: 3, windowStart: old, windowCount: 1, nextAttemptAt: 0, updatedAt: old });
      await ctx.db.insert('authAttempts', { key: 'signin:yeni', failures: 1, windowStart: Date.now(), windowCount: 1, nextAttemptAt: 0, updatedAt: Date.now() });
      await ctx.db.insert('rateLimits', { key: 'x:eski', count: 1, windowStart: old });
    });
    const result = await t.mutation(internal.authGuard.cleanupExpired, {});
    expect(result.deleted).toBe(2);
    const remaining = await t.run((ctx) => ctx.db.query('authAttempts').collect());
    expect(remaining.map((row) => row.key)).toEqual(['signin:yeni']);
  });
});
