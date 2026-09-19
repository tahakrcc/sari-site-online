import { describe, expect, it } from 'vitest';

import {
  AUTH_CONNECTION_MESSAGE,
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
    expect(message).toBe('Kayıt doğrulamasının süresi doldu. Lütfen yeniden dene.');
    expect(message).not.toMatch(/CONVEX|Request ID|node_modules|\.ts:/u);
  });

  it('kullanıcı adı, bekleme ve bağlantı durumlarını ayırır', () => {
    expect(signupErrorMessage(new Error('Account taha already exists'))).toContain('zaten alınmış');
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
