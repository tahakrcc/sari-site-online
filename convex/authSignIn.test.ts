import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';

const PASSWORD = 'dogruSifre123';

async function attemptSignIn(t: ReturnType<typeof convexTest>, username: string, password: string) {
  try {
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username, password, flow: 'signIn' },
    });
    return { ok: true, error: '' };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

describe('giriş akışı', () => {
  it('kayıt olup giriş yapar', async () => {
    const t = convexTest(schema, modules);
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'oyuncu_bir', password: PASSWORD, flow: 'signUp' },
    });
    const result = await attemptSignIn(t, 'oyuncu_bir', PASSWORD);
    expect(result.ok).toBe(true);
  });

  it('var olmayan kullanıcı ile yanlış şifre aynı mesajı döndürür', async () => {
    const t = convexTest(schema, modules);
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'oyuncu_iki', password: PASSWORD, flow: 'signUp' },
    });
    const wrongPassword = await attemptSignIn(t, 'oyuncu_iki', 'yanlisSifre123');
    const noSuchUser = await attemptSignIn(t, 'boyle_biri_yok', 'yanlisSifre123');
    expect(wrongPassword.ok).toBe(false);
    expect(noSuchUser.ok).toBe(false);
    // Hangi kullanıcı adının kayıtlı olduğu mesajdan anlaşılmamalı.
    expect(wrongPassword.error).toContain('Kullanıcı adı veya şifre hatalı');
    expect(noSuchUser.error).toContain('Kullanıcı adı veya şifre hatalı');
  });

  it('ardışık başarısız denemelerde gecikme uygular', async () => {
    const t = convexTest(schema, modules);
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'oyuncu_uc', password: PASSWORD, flow: 'signUp' },
    });
    const errors: string[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const result = await attemptSignIn(t, 'oyuncu_uc', 'yanlisSifre123');
      expect(result.ok).toBe(false);
      errors.push(result.error);
    }
    expect(errors.some((message) => message.includes('Çok fazla deneme'))).toBe(true);
  });

  it('hesap kilitlenmez: gecikme kaydı silinince doğru şifre hemen çalışır', async () => {
    const t = convexTest(schema, modules);
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'oyuncu_dort', password: PASSWORD, flow: 'signUp' },
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await attemptSignIn(t, 'oyuncu_dort', 'yanlisSifre123');
    }
    // Gecikme penceresi geçmiş gibi davran (testte saat ilerletilemez).
    await t.run(async (ctx) => {
      const row = await ctx.db.query('authAttempts').withIndex('by_key', (q) => q.eq('key', 'signin:oyuncu_dort')).unique();
      if (row) await ctx.db.patch(row._id, { nextAttemptAt: 0, windowStart: Date.now() - 120_000, windowCount: 0 });
    });
    const success = await attemptSignIn(t, 'oyuncu_dort', PASSWORD);
    expect(success.ok).toBe(true);
    // Başarılı giriş sayacı tamamen siler.
    const rows = await t.run((ctx) => ctx.db.query('authAttempts').collect());
    expect(rows.filter((row) => row.key === 'signin:oyuncu_dort')).toHaveLength(0);
  });

  it('sistem kullanıcı adıyla kayıt açılamaz', async () => {
    const t = convexTest(schema, modules);
    const result = await (async () => {
      try {
        await t.action(api.auth.signIn, {
          provider: 'password',
          params: { username: 'sistempazari', password: PASSWORD, flow: 'signUp' },
        });
        return { ok: true, error: '' };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
    expect(result.ok).toBe(false);
  });

  it('şifre politikasına uymayan kayıt reddedilir', async () => {
    const t = convexTest(schema, modules);
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'zayif_sifre', password: 'kisa', flow: 'signUp' },
    })).rejects.toThrow();
  });
});
