import { describe, expect, it } from 'vitest';

import {
  AUTH_CONNECTION_MESSAGE,
  accountSuspensionFromError,
  accountSuspensionRemaining,
  authChallengeRequired,
  authRetryAfterSeconds,
  authRetryRemainingSeconds,
  recoveryErrorMessage,
  signinErrorMessage,
  signupErrorMessage,
} from './authMessages';

describe('kayıt hata mesajları', () => {
  it('Convex teknik ayrıntılarını kullanıcı mesajına taşımaz', () => {
    const error = new Error('[CONVEX A(auth:signIn)] [Request ID: abc] Server Error\nUncaught Error: Kayıt güvenlik doğrulaması geçersiz veya süresi dolmuş.\n at authorize (../../convex/auth.ts:113:34)\n at node_modules/pkg/index.ts:12:2');
    const message = signupErrorMessage(error);
    expect(message).toBe('Kayıt doğrulaması geçersiz veya süresi dolmuş. Lütfen yeniden doğrula.');
    expect(message).not.toMatch(/CONVEX|Request ID|node_modules|\.ts:/u);
  });

  it('kullanıcı adı, bekleme ve bağlantı durumlarını ayırır', () => {
    expect(signupErrorMessage(new Error('Account taha already exists'))).toContain('zaten alınmış');
    expect(signupErrorMessage(Object.assign(new Error('Server Error'), { data: 'SIGNUP_USERNAME_TAKEN' })))
      .toBe('Bu kullanıcı adı zaten alınmış. Giriş yap veya farklı bir ad seç.');
    expect(signupErrorMessage(new Error('Çok fazla deneme yapıldı. 12 saniye sonra tekrar deneyin.'))).toBe('Çok fazla kayıt denemesi yapıldı. 12 saniye sonra yeniden dene.');
    expect(signupErrorMessage(new Error('WebSocket connection failed'))).toBe(AUTH_CONNECTION_MESSAGE);
  });

  it('bilinmeyen sunucu metnini ekrana yansıtmaz', () => {
    const message = signupErrorMessage(new Error('secret-internal-diagnostic-value'));
    expect(message).toBe('Kayıt şu anda tamamlanamadı. Bilgilerini kontrol edip yeniden dene.');
    expect(message).not.toContain('secret-internal');
  });
});

describe('giriş ve hesap kurtarma hata mesajları', () => {
  it('production data ve eski kimlik hatalarını ortak mesaja çevirir', () => {
    for (const error of [
      Object.assign(new Error('Server Error'), { data: 'Kullanıcı adı veya şifre hatalı.' }),
      { data: { message: 'InvalidAccountId' } },
      new Error('InvalidSecret'),
    ]) expect(signinErrorMessage(error)).toBe('Kullanıcı adı veya şifre hatalı.');
    expect(signinErrorMessage(new Error('Failed to fetch'))).toBe(AUTH_CONNECTION_MESSAGE);
  });
  it('süreli hesap yasağında yönetici mesajını ve kalan süreyi çıkarır', () => {
    const error = new Error('[CONVEX A(auth:signIn)] Server Error\nUncaught Error: ACCOUNT_SUSPENDED|1900000000000|Piyasa%20manip%C3%BClasyonu%20tespit%20edildi.\n at authorize');
    const suspension = accountSuspensionFromError(error);
    expect(suspension).toEqual({
      permanent: false,
      bannedUntil: 1_900_000_000_000,
      adminMessage: 'Piyasa manipülasyonu tespit edildi.',
    });
    expect(accountSuspensionRemaining(suspension!, 1_899_906_580_000)).toBe('1 gün 1 saat');
  });

  it('kalıcı yasağı ayırır ve bozuk yasak yanıtını reddeder', () => {
    expect(accountSuspensionFromError(new Error('ACCOUNT_SUSPENDED|permanent|Kural%20ihlali'))).toEqual({
      permanent: true,
      bannedUntil: undefined,
      adminMessage: 'Kural ihlali',
    });
    expect(accountSuspensionRemaining({ permanent: true })).toBe('Kalıcı');
    expect(accountSuspensionFromError(new Error('ACCOUNT_SUSPENDED|bozuk|mesaj'))).toBeNull();
    expect(accountSuspensionFromError(new Error('Invalid credentials'))).toBeNull();
  });

  it('yasak sayacını dakika ve süre dolumu halinde anlaşılır gösterir', () => {
    expect(accountSuspensionRemaining({ permanent: false, bannedUntil: 10_030_000 }, 10_000_000)).toBe('1 dakika');
    expect(accountSuspensionRemaining({ permanent: false, bannedUntil: 10_000_000 }, 10_000_000)).toBe('Süre doldu');
  });

  it('insan doğrulaması gereken giriş hatasını ayırt eder', () => {
    expect(authChallengeRequired(new Error('AUTH_CHALLENGE_REQUIRED|İnsan doğrulaması gerekli.'))).toBe(true);
    expect(authChallengeRequired(new Error('Kullanıcı adı veya şifre hatalı.'))).toBe(false);
  });

  it('yanlış şifre, bağlantı ve bekleme durumlarını birbirinden ayırır', () => {
    expect(signinErrorMessage(new Error('Invalid credentials'))).toBe('Kullanıcı adı veya şifre hatalı.');
    expect(signinErrorMessage(new Error('WebSocket connection failed'))).toBe(AUTH_CONNECTION_MESSAGE);
    expect(signinErrorMessage(new Error('Çok fazla deneme yapıldı. 18 saniye sonra tekrar deneyin.')))
      .toBe('Çok fazla yanlış giriş denemesi yapıldı. 18 saniye sonra yeniden dene.');
  });

  it('hesap kurtarmada bağlantı ve bekleme mesajlarını anlaşılır gösterir', () => {
    expect(recoveryErrorMessage(new Error('Network request failed'))).toBe(AUTH_CONNECTION_MESSAGE);
    expect(recoveryErrorMessage(new Error('Çok fazla deneme yapıldı. 9 saniye sonra tekrar deneyin.')))
      .toBe('Çok fazla şifre sıfırlama denemesi yapıldı. 9 saniye sonra yeniden dene.');
  });

  it('bilinmeyen teknik giriş ve kurtarma ayrıntılarını gizler', () => {
    const technical = new Error('[CONVEX A(auth:signIn)] [Request ID: secret] Server Error\nTypeError: internal-only');
    expect(signinErrorMessage(technical)).toBe('Giriş şu anda tamamlanamadı. Lütfen yeniden dene.');
    expect(recoveryErrorMessage(technical)).toBe('Şifre sıfırlanamadı. Lütfen yeniden dene.');
  });

  it('sunucunun bekleme süresini teknik Convex metninden çıkarır', () => {
    const throttled = new Error('[CONVEX A(auth:signIn)] [Request ID: abc] Server Error\nUncaught Error: Çok fazla deneme yapıldı. 17 saniye sonra tekrar deneyin.\n at authorize (../../convex/auth.ts:155:10)');
    expect(authRetryAfterSeconds(throttled)).toBe(17);
    expect(authRetryAfterSeconds(new Error('Kullanıcı adı veya şifre hatalı.'))).toBe(0);
  });

  it('bekleme sayacını mutlak bitiş zamanından hesaplar', () => {
    expect(authRetryRemainingSeconds(17_001, 10_000)).toBe(8);
    expect(authRetryRemainingSeconds(17_000, 17_000)).toBe(0);
    expect(authRetryRemainingSeconds(16_000, 17_000)).toBe(0);
  });
});
