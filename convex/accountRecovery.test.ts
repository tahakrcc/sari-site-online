import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import {
  formatRecoveryCode,
  normalizeRecoveryCode,
  recoveryCodeFormatError,
  RECOVERY_CODE_LENGTH,
} from '../shared/recoveryCode';
import { testSignupProof } from './testSignupProof';

const PASSWORD = 'ilkSifre123!';
const NEW_PASSWORD = 'yeniSifre456!';

// Gerçek bir hesap yaratır (kayıt akışının kendisi ile).
async function signUp(t: ReturnType<typeof convexTest>, username: string) {
  const verification = await testSignupProof();
  await t.action(api.auth.signIn, {
    provider: 'password',
    params: { username, password: PASSWORD, flow: 'signUp', ...verification },
  });
  const userId = await t.run(async (ctx) => {
    const accounts = await ctx.db.query('authAccounts').collect();
    const account = accounts.find((row) => row.provider === 'password' && row.providerAccountId === username);
    return account!.userId;
  });
  return { userId, client: t.withIdentity({ subject: userId }) };
}

describe('kurtarma kodu biçimi', () => {
  it('okunması kolay gruplara ayırır ve karışan karakterleri düzeltir', () => {
    expect(formatRecoveryCode('ABCDEFGHJKMNPQRSTVWX')).toBe('ABCDE-FGHJK-MNPQR-STVWX');
    // Kullanıcı O yazarsa 0, I/L yazarsa 1 kabul edilir.
    expect(normalizeRecoveryCode('abcde-fghjk-mnpqr-stvwo')).toBe('ABCDEFGHJKMNPQRSTVW0');
    expect(normalizeRecoveryCode('ABCDE FGHJK MNPQR STVWI')).toBe('ABCDEFGHJKMNPQRSTVW1');
  });

  it('yanlış uzunluğu ve geçersiz karakteri reddeder', () => {
    expect(recoveryCodeFormatError('KISA')).toContain(String(RECOVERY_CODE_LENGTH));
    expect(recoveryCodeFormatError('ABCDE-FGHJK-MNPQR-STVW!')).toContain('geçersiz');
    expect(recoveryCodeFormatError('ABCDE-FGHJK-MNPQR-STVWX')).toBeNull();
  });
});

describe('hesap kurtarma', () => {
  it('aynı doğrulanmış kodu eşzamanlı olarak yalnızca bir kez tüketir', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert('users', {});
      await ctx.db.insert('accountRecoveryCodes', {
        userId: id,
        codeHash: 'verified-hash',
        createdAt: Date.now(),
      });
      return id;
    });

    const [first, second] = await Promise.all([
      t.mutation(internal.accountRecoveryStore.consumeVerifiedCode, {
        userId,
        expectedCodeHash: 'verified-hash',
        consumptionToken: 'first',
        now: Date.now(),
      }),
      t.mutation(internal.accountRecoveryStore.consumeVerifiedCode, {
        userId,
        expectedCodeHash: 'verified-hash',
        consumptionToken: 'second',
        now: Date.now(),
      }),
    ]);

    expect([first, second].filter(Boolean)).toHaveLength(1);
  });

  it('kayıttan sonra bir kez kod verir, ikinci kez vermez', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma1');

    const before = await client.query(api.accountRecovery.status, {});
    expect(before).toEqual({ hasRecoveryCode: false });

    const issued = await client.action(api.accountRecovery.ensureCode, {});
    expect(issued.ok).toBe(true);
    if (!issued.ok) throw new Error('kod üretilemedi');
    expect(recoveryCodeFormatError(issued.recoveryCode)).toBeNull();

    const after = await client.query(api.accountRecovery.status, {});
    expect(after).toEqual({ hasRecoveryCode: true });

    // Oturumu ele geçiren biri sessizce ikinci bir kod alamaz.
    const second = await client.action(api.accountRecovery.ensureCode, {});
    expect(second.ok).toBe(false);
  });

  it('doğru kodla şifre sıfırlar, yeni kod verir ve eski kod bir daha çalışmaz', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma2');
    const issued = await client.action(api.accountRecovery.ensureCode, {});
    if (!issued.ok) throw new Error('kod üretilemedi');

    const reset = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma2',
      recoveryCode: issued.recoveryCode,
      newPassword: NEW_PASSWORD,
    });
    expect(reset.ok).toBe(true);
    if (!reset.ok) throw new Error('sıfırlanamadı');
    expect(reset.recoveryCode).not.toBe(issued.recoveryCode);

    // Yeni şifre çalışır.
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kurtarma2', password: NEW_PASSWORD, flow: 'signIn' },
    })).resolves.toBeDefined();

    // Eski şifre artık çalışmaz.
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kurtarma2', password: PASSWORD, flow: 'signIn' },
    })).rejects.toThrow();

    // Tek kullanımlık: aynı kod ikinci kez kabul edilmez.
    const replay = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma2',
      recoveryCode: issued.recoveryCode,
      newPassword: 'baskaSifre789!',
    });
    expect(replay.ok).toBe(false);
  });

  it('saldırganın yanlış denemelerinden sonra insan doğrulamasıyla doğru kurtarma kodunu kabul eder', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma_kilitlenmez');
    const issued = await client.action(api.accountRecovery.ensureCode, {});
    if (!issued.ok) throw new Error('kod üretilemedi');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await t.action(api.accountRecovery.resetPasswordWithCode, {
        username: 'kurtarma_kilitlenmez',
        recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
        newPassword: NEW_PASSWORD,
      });
      expect(result.ok).toBe(false);
    }

    const challenged = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma_kilitlenmez',
      recoveryCode: issued.recoveryCode,
      newPassword: NEW_PASSWORD,
    });
    expect(challenged).toMatchObject({ ok: false });
    if (challenged.ok) throw new Error('doğrulama bekleniyordu');
    expect(challenged.error).toContain('AUTH_CHALLENGE_REQUIRED');

    const reset = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma_kilitlenmez',
      recoveryCode: issued.recoveryCode,
      newPassword: NEW_PASSWORD,
      ...await testSignupProof('recovery'),
    });
    expect(reset.ok).toBe(true);
  });

  it('yanlış kodu reddeder ve var olmayan kullanıcıyı sızdırmaz', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma3');
    await client.action(api.accountRecovery.ensureCode, {});

    const wrongCode = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma3',
      recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
      newPassword: NEW_PASSWORD,
    });
    const missingUser = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'hicyokboyle',
      recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
      newPassword: NEW_PASSWORD,
    });
    expect(wrongCode.ok).toBe(false);
    expect(missingUser.ok).toBe(false);
    // Var olan ve olmayan kullanıcı ayırt edilemez.
    if (wrongCode.ok || missingUser.ok) throw new Error('beklenmeyen başarı');
    expect(wrongCode.error).toBe(missingUser.error);

    // Eski şifre hâlâ geçerli: başarısız kurtarma hesabı bozmaz.
    await expect(t.action(api.auth.signIn, {
      provider: 'password',
      params: { username: 'kurtarma3', password: PASSWORD, flow: 'signIn' },
    })).resolves.toBeDefined();
  });

  it('kurtarma denemelerini hız sınırına tabi tutar', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma4');
    await client.action(api.accountRecovery.ensureCode, {});

    const results = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      results.push(await t.action(api.accountRecovery.resetPasswordWithCode, {
        username: 'kurtarma4',
        recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
        newPassword: NEW_PASSWORD,
      }));
    }
    const throttled = results.filter((result) => !result.ok && result.error.includes('Çok fazla deneme'));
    expect(throttled.length).toBeGreaterThan(0);
  });

  it('saatlik tavan, dakikalık pencere yenilense bile tahmin denemesini durdurur', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma6');
    await client.action(api.accountRecovery.ensureCode, {});

    const guess = async () => t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma6',
      recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
      newPassword: NEW_PASSWORD,
      ...await testSignupProof('recovery'),
    });
    // Sabırlı bir saldırgan gecikmeyi bekleyip dakikalık pencereyi tazeleyebilir.
    const resetMinuteWindow = () => t.run(async (ctx) => {
      const row = await ctx.db
        .query('authAttempts')
        .withIndex('by_key', (q) => q.eq('key', 'recovery:kurtarma6'))
        .unique();
      if (row) await ctx.db.patch(row._id, { nextAttemptAt: 0, windowStart: Date.now(), windowCount: 0 });
    });

    const errors: string[] = [];
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const result = await guess();
      expect(result.ok).toBe(false);
      if (!result.ok) errors.push(result.error);
      await resetMinuteWindow();
    }

    // Dakikalık pencere her seferinde tazelenmiş olsa da saatlik tavan (20) devreye girer.
    const throttled = errors.filter((message) => message.includes('Çok fazla deneme'));
    expect(throttled.length).toBeGreaterThan(0);
    expect(errors.slice(-1)[0]).toContain('Çok fazla deneme');
  });

  it('tekrarlanan başarısız denemede hesap sahibine uyarı bildirimi yazar', async () => {
    const t = convexTest(schema, modules);
    const { userId, client } = await signUp(t, 'kurtarma7');
    await client.action(api.accountRecovery.ensureCode, {});
    // Bildirimin gidebilmesi için oyuncu profili gerekir.
    await t.run((ctx) => ctx.db.insert('players', {
      userId,
      role: 'player' as const,
      displayName: 'Kurtarma7',
      username: 'kurtarma7',
      avatarInitials: 'KU',
      city: 'İstanbul',
      balance: 0,
      xp: 0,
      level: 1,
      levelTitle: 'Yeni Sürücü',
      reputationRating: 5,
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
    }));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await t.action(api.accountRecovery.resetPasswordWithCode, {
        username: 'kurtarma7',
        recoveryCode: 'ABCDE-FGHJK-MNPQR-STVWX',
        newPassword: NEW_PASSWORD,
        ...await testSignupProof('recovery'),
      });
      await t.run(async (ctx) => {
        const row = await ctx.db.query('authAttempts').withIndex('by_key', (q) => q.eq('key', 'recovery:kurtarma7')).unique();
        if (row) await ctx.db.patch(row._id, { nextAttemptAt: 0, windowStart: Date.now(), windowCount: 0 });
      });
    }

    const notifications = await t.run((ctx) => ctx.db.query('notifications').collect());
    expect(notifications.some((row) => row.title.includes('kurtarma denemesi'))).toBe(true);
  });

  it('yanlış şifre saldırısından sonra insan doğrulamasıyla kurtarma kodu yenilenir', async () => {
    const t = convexTest(schema, modules);
    const { client } = await signUp(t, 'kurtarma5');
    const issued = await client.action(api.accountRecovery.ensureCode, {});
    if (!issued.ok) throw new Error('kod üretilemedi');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const wrong = await client.action(api.accountRecovery.regenerate, { currentPassword: 'yanlisSifre123' });
      expect(wrong.ok).toBe(false);
    }

    const challenged = await client.action(api.accountRecovery.regenerate, { currentPassword: PASSWORD });
    expect(challenged).toMatchObject({ ok: false });
    if (challenged.ok) throw new Error('doğrulama bekleniyordu');
    expect(challenged.error).toContain('AUTH_CHALLENGE_REQUIRED');

    const renewed = await client.action(api.accountRecovery.regenerate, {
      currentPassword: PASSWORD,
      ...await testSignupProof('recovery-regenerate'),
    });
    expect(renewed.ok).toBe(true);
    if (!renewed.ok) throw new Error('yenilenemedi');
    expect(renewed.recoveryCode).not.toBe(issued.recoveryCode);

    // Yenileme eski kodu geçersiz kılar.
    const oldCodeReset = await t.action(api.accountRecovery.resetPasswordWithCode, {
      username: 'kurtarma5',
      recoveryCode: issued.recoveryCode,
      newPassword: NEW_PASSWORD,
    });
    expect(oldCodeReset.ok).toBe(false);
  });
});
