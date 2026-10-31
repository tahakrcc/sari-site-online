import { serverErrorNotice } from '@/lib/convexLogger';

export const AUTH_CONNECTION_MESSAGE = 'Sunucuya bağlanılamıyor. Bağlantını kontrol edip birkaç saniye sonra yeniden dene.';

export type AccountSuspensionNotice = {
  permanent: boolean;
  bannedUntil?: number;
  adminMessage: string;
};

function rawMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = error.data;
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') return data.message;
  }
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

export function accountSuspensionFromError(error: unknown): AccountSuspensionNotice | null {
  const raw = rawMessage(error);
  const match = raw.match(/ACCOUNT_SUSPENDED\|([^|\s\]]+)\|([^\s\]]+)/u);
  if (!match) return null;

  const permanent = match[1] === 'permanent';
  const bannedUntil = permanent ? undefined : Number(match[1]);
  if (!permanent && (!Number.isFinite(bannedUntil) || (bannedUntil ?? 0) <= 0)) return null;

  let adminMessage = 'Belirtilmedi';
  try {
    adminMessage = decodeURIComponent(match[2]).trim() || adminMessage;
  } catch {
    // Bozuk veya eski bir sunucu yanıtı teknik metni kullanıcıya sızdırmamalı.
  }

  return { permanent, bannedUntil, adminMessage };
}

export function accountSuspensionRemaining(
  suspension: Pick<AccountSuspensionNotice, 'permanent' | 'bannedUntil'>,
  now: number = Date.now(),
): string {
  if (suspension.permanent) return 'Kalıcı';
  const remainingMs = (suspension.bannedUntil ?? 0) - now;
  if (remainingMs <= 0) return 'Süre doldu';

  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days} gün ${hours} saat` : `${days} gün`;
  if (hours > 0) return minutes > 0 ? `${hours} saat ${minutes} dakika` : `${hours} saat`;
  return `${minutes} dakika`;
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

  if (/SIGNUP_USERNAME_TAKEN|Account\s+.+\s+already exists|zaten (?:alınmış|kullanılıyor)/iu.test(raw)) {
    return 'Bu kullanıcı adı zaten alınmış. Giriş yap veya farklı bir ad seç.';
  }
  if (/güvenlik doğrulaması geçersiz|doğrulama.*süresi dol/iu.test(safe)) {
    return 'Kayıt doğrulaması geçersiz veya süresi dolmuş. Lütfen yeniden doğrula.';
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
  if (/Invalid credentials|InvalidAccountId|InvalidSecret|Kullanıcı adı veya şifre hatalı/iu.test(`${raw}\n${safe}`)) {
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
