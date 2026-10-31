import { runtimeLocaleTag } from './runtimeLocale';

export function formatDateTime(realMs: number, _locale?: string) {
  return new Intl.DateTimeFormat(runtimeLocaleTag(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(realMs));
}

export function formatCountdown(targetMs: number, nowMs = Date.now(), _locale: 'tr' = 'tr') {
  const totalMinutes = Math.max(0, Math.ceil((targetMs - nowMs) / 60_000));
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} gün ${hours} saat`;
  if (hours > 0) return `${hours} saat ${minutes} dakika`;
  return `${minutes} dakika`;
}

export function formatRelativeTime(realMs: number, nowMs = Date.now()) {
  const elapsedMinutes = Math.max(0, Math.floor((nowMs - realMs) / 60_000));
  if (elapsedMinutes < 1) return 'az önce';
  if (elapsedMinutes < 60) return `${elapsedMinutes} dk önce`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

/** İlan kartındaki tarihi kayıt anında dondurulmuş etiketten değil yayın zamanından gösterir. */
export function formatListingPublishedAt(publishedAt?: string, fallback = ''): string {
  if (!publishedAt) return fallback;
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return fallback;
  return new Intl.DateTimeFormat(runtimeLocaleTag(), {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  }).format(timestamp);
}
