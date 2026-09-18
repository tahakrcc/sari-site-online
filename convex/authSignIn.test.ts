import { convexTest } from 'convex-test';
import { Scrypt } from 'lucia';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';
import { testSignupProof } from './testSignupProof';

const PASSWORD = 'dogruSifre123!';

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

async function register(t: ReturnType<typeof convexTest>, username: string, password = PASSWORD) {
  const verification = await testSignupProof();
  return t.action(api.auth.signIn, {
    provider: 'password',
    params: { username, password, flow: 'signUp', ...verification },
  });
}

describe('giriş akışı', () => {
  it('yerel deployment bayrağıyla tarayıcı kanıtı olmadan kayıt olur', async () => {
    const previousFlag = process.env.LOCAL_SIGNUP_WITHOUT_PROOF;
    const previousUrl = process.env.CONVEX_CLOUD_URL;
    process.env.LOCAL_SIGNUP_WITHOUT_PROOF = '1';
    process.env.CONVEX_CLOUD_URL = 'http://127.0.0.1:3210';
    try {
      const t = convexTest(schema, modules);
      await t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'yerel_oyuncu', password: PASSWORD, flow: 'signUp' },
      });
      expect((await attemptSignIn(t, 'yerel_oyuncu', PASSWORD)).ok).toBe(true);
    } finally {
      if (previousFlag === undefined) delete process.env.LOCAL_SIGNUP_WITHOUT_PROOF;
      else process.env.LOCAL_SIGNUP_WITHOUT_PROOF = previousFlag;
      if (previousUrl === undefined) delete process.env.CONVEX_CLOUD_URL;
      else process.env.CONVEX_CLOUD_URL = previousUrl;
    }
  });

  it('yerel bayrak yanlışlıkla açılsa bile bulut adresinde kanıt ister', async () => {
    const previousFlag = process.env.LOCAL_SIGNUP_WITHOUT_PROOF;
    const previousUrl = process.env.CONVEX_CLOUD_URL;
    process.env.LOCAL_SIGNUP_WITHOUT_PROOF = '1';
    process.env.CONVEX_CLOUD_URL = 'https://shocking-rabbit-956.convex.cloud';
    try {
      const t = convexTest(schema, modules);
      await expect(t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'bulut_oyuncu', password: PASSWORD, flow: 'signUp' },
      })).rejects.toThrow('güvenlik doğrulaması');
    } finally {
      if (previousFlag === undefined) delete process.env.LOCAL_SIGNUP_WITHOUT_PROOF;
      else process.env.LOCAL_SIGNUP_WITHOUT_PROOF = previousFlag;
      if (previousUrl === undefined) delete process.env.CONVEX_CLOUD_URL;
      else process.env.CONVEX_CLOUD_URL = previousUrl;
    }
  });

  it('kayıt olup giriş yapar', async () => {
    const t = convexTest(schema, modules);
    await register(t, 'oyuncu_bir');
    const result = await attemptSignIn(t, 'oyuncu_bir', PASSWORD);
    expect(result.ok).toBe(true);
  });

  it('önceki Password sağlayıcısının Scrypt özetiyle kayıtlı hesaba giriş yapar', async () => {
    const t = convexTest(schema, modules);
    const legacySecret = await new Scrypt().hash(PASSWORD);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'eski_hesap' });
      await ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: 'eski_hesap',
        secret: legacySecret,
      });
    });

    expect((await attemptSignIn(t, 'eski_hesap', PASSWORD)).ok).toBe(true);
    expect((await attemptSignIn(t, 'eski_hesap', 'yanlisSifre123')).ok).toBe(false);
  });

  it('tam sekiz karakterlik güçlü şifreyle kayıt olup giriş yapar', async () => {
    const t = convexTest(schema, modules);
    const password = 'Aa12!?xy';
    await register(t, 'sekiz_karakter', password);
    expect((await attemptSignIn(t, 'sekiz_karakter', password)).ok).toBe(true);
  });

  it('var olmayan kullanıcı ile yanlış şifre aynı mesajı döndürür', async () => {
    const t = convexTest(schema, modules);
    await register(t, 'oyuncu_iki');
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
    await register(t, 'oyuncu_uc');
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
    await register(t, 'oyuncu_dort');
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
        await register(t, 'sistempazari');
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

  it('farklı kullanıcı adlarıyla kayıt açmayı dağıtım genelinde sınırlar', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert('authAttempts', {
        key: 'signup:global:minute',
        failures: 0,
        windowStart: now,
        windowCount: 500,
        nextAttemptAt: 0,
        updatedAt: now,
      });
    });

    await expect(register(t, 'tamamen_yeni_ad')).rejects.toThrow('Çok fazla deneme');

    const account = await t.run((ctx) => ctx.db
      .query('authAccounts')
      .withIndex('providerAndAccountId', (q) => q.eq('provider', 'password').eq('providerAccountId', 'tamamen_yeni_ad'))
      .unique());
    expect(account).toBeNull();
  });

  it('kayıt için imzalı insan doğrulaması ister ve kanıtı yalnız bir kez kullanır', async () => {
    const t = convexTest(schema, modules);
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kanitsiz_kayit', password: PASSWORD, flow: 'signUp' },
    })).rejects.toThrow('güvenlik doğrulaması');

    const verification = await testSignupProof();
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kanitli_kayit', password: PASSWORD, flow: 'signUp', ...verification },
    });
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kanit_tekrari', password: PASSWORD, flow: 'signUp', ...verification },
    })).rejects.toThrow('güvenlik doğrulaması');
  });

  it('doğru şifre sonrası uzaklaştırma nedenini gösterir ve süresi dolunca erişimi açar', async () => {
    const t = convexTest(schema, modules);
    await register(t, 'uzak_oyuncu');
    const setup = await t.run(async (ctx) => {
      const account = await ctx.db.query('authAccounts').withIndex('providerAndAccountId', (q) => q.eq('provider', 'password').eq('providerAccountId', 'uzak_oyuncu')).unique();
      if (!account) throw new Error('test hesabı yok');
      const playerId = await ctx.db.insert('players', {
        userId: account.userId, role: 'player', displayName: 'Uzak Oyuncu', username: 'uzak_oyuncu', avatarInitials: 'UO', city: 'İstanbul', balance: 0,
        xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], bannedUntil: Date.now() + 60_000, banReason: 'Kural ihlali', createdAt: Date.now(),
      });
      return { userId: account.userId, playerId };
    });
    const blocked = await attemptSignIn(t, 'uzak_oyuncu', PASSWORD);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('ACCOUNT_SUSPENDED');
    expect(decodeURIComponent(blocked.error)).toContain('Kural ihlali');
    const wrong = await attemptSignIn(t, 'uzak_oyuncu', 'yanlisSifre123');
    expect(wrong.error).not.toContain('Kural ihlali');

    await t.run((ctx) => ctx.db.patch(setup.playerId, { bannedUntil: Date.now() - 1 }));
    expect((await attemptSignIn(t, 'uzak_oyuncu', PASSWORD)).ok).toBe(true);
    await t.run(async (ctx) => {
      const player = await ctx.db.get(setup.playerId);
      expect(player?.bannedUntil).toBeUndefined();
      expect(player?.banReason).toBeUndefined();
    });
  });
});
