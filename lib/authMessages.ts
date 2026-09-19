import { serverErrorNotice } from '@/lib/convexLogger';

export const AUTH_CONNECTION_MESSAGE = 'Sunucuya bağlanılamıyor. Bağlantını kontrol edip birkaç saniye sonra yeniden dene.';

function rawMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '';
}

function safeServerMessage(raw: string): string {
  return raw.includes('[CONVEX') ? serverErrorNotice(raw).message : raw.trim();
}

function isConnectionError(raw: string, safe: string): boolean {
  return /network|fetch|connection|socket|bağlant|ulaşılam/iu.test(`${raw}\n${safe}`);
}

function retrySeconds(message: string): string | undefined {
  return message.match(/(\d+)\s*saniye/iu)?.[1];
}

export function authRetryAfterSeconds(error: unknown): number {
  const raw = rawMessage(error);
  const safe = safeServerMessage(raw);
  if (!/çok fazla deneme/iu.test(`${raw}\n${safe}`)) return 0;
  const seconds = Number(retrySeconds(`${safe}\n${raw}`) ?? 0);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

export function authRetryRemainingSeconds(retryUntil: number, now: number = Date.now()): number {
  if (retryUntil <= now) return 0;
  return Math.ceil((retryUntil - now) / 1000);
}

export function authChallengeRequired(error: unknown): boolean {
  return rawMessage(error).includes('AUTH_CHALLENGE_REQUIRED');
}

export function signupErrorMessage(error: unknown): string {
  const raw = rawMessage(error);
  const safe = safeServerMessage(raw);

  if (/Account\s+.+\s+already exists|zaten (?:alınmış|kullanılıyor)/iu.test(raw)) {
    return 'Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seç.';
  }
  if (/güvenlik doğrulaması geçersiz|doğrulama.*süresi dol/iu.test(safe)) {
    return 'Kayıt doğrulamasının süresi doldu. Lütfen yeniden dene.';
  }
  if (/doğrulaması tamamlanmadı|doğrulama iptal/iu.test(safe)) {
    return 'Kayıt doğrulaması tamamlanmadı. Hazır olduğunda yeniden deneyebilirsin.';
  }
  if (/çok fazla deneme/iu.test(safe)) {
    const seconds = retrySeconds(safe);
    return seconds
      ? `Çok fazla kayıt denemesi yapıldı. ${seconds} saniye sonra yeniden dene.`
      : 'Çok fazla kayıt denemesi yapıldı. Biraz bekleyip yeniden dene.';
  }
  if (isConnectionError(raw, safe)) {
    return AUTH_CONNECTION_MESSAGE;
  }

  return 'Kayıt şu anda tamamlanamadı. Bilgilerini kontrol edip yeniden dene.';
}

export function signinErrorMessage(error: unknown): string {
  const raw = rawMessage(error);
  const safe = safeServerMessage(raw);

  if (isConnectionError(raw, safe)) return AUTH_CONNECTION_MESSAGE;
  if (/çok fazla deneme/iu.test(safe)) {
    const seconds = retrySeconds(safe);
    return seconds
      ? `Çok fazla yanlış giriş denemesi yapıldı. ${seconds} saniye sonra yeniden dene.`
      : 'Çok fazla yanlış giriş denemesi yapıldı. Biraz bekleyip yeniden dene.';
  }
  if (/Invalid credentials|Kullanıcı adı veya şifre hatalı/iu.test(`${raw}\n${safe}`)) {
    return 'Kullanıcı adı veya şifre hatalı.';
  }

  return 'Giriş şu anda tamamlanamadı. Lütfen yeniden dene.';
}

export function recoveryErrorMessage(error: unknown): string {
  const raw = rawMessage(error);
  const safe = safeServerMessage(raw);

  if (isConnectionError(raw, safe)) return AUTH_CONNECTION_MESSAGE;
  if (/çok fazla deneme/iu.test(safe)) {
    const seconds = retrySeconds(safe);
    return seconds
      ? `Çok fazla şifre sıfırlama denemesi yapıldı. ${seconds} saniye sonra yeniden dene.`
      : 'Çok fazla şifre sıfırlama denemesi yapıldı. Biraz bekleyip yeniden dene.';
  }

  return 'Şifre sıfırlanamadı. Lütfen yeniden dene.';
}
