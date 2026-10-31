import { convexTest } from 'convex-test';
import { Scrypt } from 'lucia';
import { describe, expect, it, vi } from 'vitest';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';
import { testSignupProof } from './testSignupProof';

const PASSWORD = 'dogruSifre123!';

async function attemptSignIn(
  t: ReturnType<typeof convexTest>,
  username: string,
  password: string,
  verification: Record<string, string> = {},
) {
  try {
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { username, password, flow: 'signIn', ...verification },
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

  it('kayıtlı kullanıcı adına yeniden kayıt denenince açık hata kodu döndürür', async () => {
    const t = convexTest(schema, modules);
    await register(t, 'kayitli_oyuncu');
    await expect(register(t, 'kayitli_oyuncu', 'BaskaSifre456!')).rejects.toThrow('SIGNUP_USERNAME_TAKEN');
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

  it('hesap kilitlenmez: saldırganın yanlış denemelerinden sonra doğru şifre hemen çalışır', async () => {
    const t = convexTest(schema, modules);
    await register(t, 'oyuncu_dort');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await attemptSignIn(t, 'oyuncu_dort', 'yanlisSifre123');
    }
    const challenged = await attemptSignIn(t, 'oyuncu_dort', PASSWORD);
    expect(challenged.ok).toBe(false);
    expect(challenged.error).toContain('AUTH_CHALLENGE_REQUIRED');
    const success = await attemptSignIn(t, 'oyuncu_dort', PASSWORD, await testSignupProof('signin'));
    expect(success.ok).toBe(true);
    // Başarılı giriş sayacı tamamen siler.
    const rows = await t.run((ctx) => ctx.db.query('authAttempts').collect());
    expect(rows.filter((row) => row.key === 'signin:oyuncu_dort')).toHaveLength(0);
  });

  it('admin portalı saldırganın yanlış denemeleriyle kilitlenmez', async () => {
    const previousUsername = process.env.ADMIN_PORTAL_USERNAME;
    const previousHash = process.env.ADMIN_PORTAL_PASSWORD_HASH;
    process.env.ADMIN_PORTAL_USERNAME = 'portal_owner';
    process.env.ADMIN_PORTAL_PASSWORD_HASH = await new Scrypt().hash(PASSWORD);
    try {
      const t = convexTest(schema, modules);
      await t.run(async (ctx) => {
        const userId = await ctx.db.insert('users', { email: 'portal_owner' });
        await ctx.db.insert('players', {
          userId,
          role: 'owner',
          displayName: 'Portal Owner',
          username: 'portal_owner',
          avatarInitials: 'PO',
          city: 'İstanbul',
          balance: 0,
          xp: 0,
          level: 1,
          levelTitle: 'Owner',
          reputationRating: 0,
          reputationReviewCount: 0,
          purchaseCount: 0,
          saleCount: 0,
          successfulSaleCount: 0,
          totalTradeVolume: 0,
          totalProfit: 0,
          followerCount: 0,
          followingPlayerIds: [],
          achievements: [],
          profileFrame: 'default',
          unlockedProfileFrames: ['default'],
          showcaseVehicleIds: [],
          createdAt: Date.now(),
        });
      });

      for (let attempt = 0; attempt < 3; attempt += 1) {
        await expect(t.action(api.auth.signIn, {
          provider: 'admin-portal',
          params: { username: 'portal_owner', password: 'yanlisSifre123', flow: 'signIn' },
        })).rejects.toThrow();
      }
      await expect(t.action(api.auth.signIn, {
        provider: 'admin-portal',
        params: {
          username: 'portal_owner',
          password: PASSWORD,
          flow: 'signIn',
          ...await testSignupProof('admin-signin'),
        },
      })).resolves.toBeDefined();
    } finally {
      if (previousUsername === undefined) delete process.env.ADMIN_PORTAL_USERNAME;
      else process.env.ADMIN_PORTAL_USERNAME = previousUsername;
      if (previousHash === undefined) delete process.env.ADMIN_PORTAL_PASSWORD_HASH;
      else process.env.ADMIN_PORTAL_PASSWORD_HASH = previousHash;
    }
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

  it('kayıt kanıtı kalan TTL değişse bile yeniden kullanılamaz', async () => {
    const initialNow = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(initialNow);
    try {
      const t = convexTest(schema, modules);
      const verification = await testSignupProof();
      await t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'kanit_ilk', password: PASSWORD, flow: 'signUp', ...verification },
      });

      // Kanıt hâlâ geçerli, fakat ilk kullanımından sonra kalan TTL azaldı.
      // Eski kayan-pencere uygulaması bu noktada aynı JTI'yi yeniden kabul ediyordu.
      vi.setSystemTime(initialNow + 3 * 60 * 1000);
      await expect(t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'kanit_gecikmeli', password: PASSWORD, flow: 'signUp', ...verification },
      })).rejects.toThrow('güvenlik doğrulaması');
    } finally {
      vi.useRealTimers();
    }
  });

  it('eşzamanlı kayıt kanıtı kullanımından yalnız biri başarılı olur', async () => {
    const t = convexTest(schema, modules);
    const verification = await testSignupProof();
    const results = await Promise.allSettled([
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'kanit_yaris_bir', password: PASSWORD, flow: 'signUp', ...verification },
      }),
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { username: 'kanit_yaris_iki', password: PASSWORD, flow: 'signUp', ...verification },
      }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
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
