import { runtimeLocaleTag } from './runtimeLocale';

function localeTag(locale?: 'tr' | 'en' | string) {
  if (locale === 'tr') return 'tr-TR';
  if (locale === 'en') return 'en-US';
  return locale ?? runtimeLocaleTag();
}

export function formatDateTime(realMs: number, locale?: 'tr' | 'en' | string) {
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(realMs));
}

export function formatCountdown(targetMs: number, nowMs = Date.now(), locale: 'tr' | 'en' = 'tr') {
  const totalMinutes = Math.max(0, Math.ceil((targetMs - nowMs) / 60_000));
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (locale === 'en') {
    if (days > 0) return `${days} days ${hours} hours`;
    if (hours > 0) return `${hours} hours ${minutes} minutes`;
    return `${minutes} minutes`;
  }
  if (days > 0) return `${days} gün ${hours} saat`;
  if (hours > 0) return `${hours} saat ${minutes} dakika`;
  return `${minutes} dakika`;
}

export function formatRelativeTime(realMs: number, nowMs = Date.now(), locale = runtimeLocaleTag()) {
  const elapsedMinutes = Math.max(0, Math.floor((nowMs - realMs) / 60_000));
  const english = locale.toLocaleLowerCase().startsWith('en');
  if (elapsedMinutes < 1) return english ? 'just now' : 'az önce';
  if (elapsedMinutes < 60) return english ? `${elapsedMinutes} min ago` : `${elapsedMinutes} dk önce`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return english ? `${hours} hr ago` : `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return english ? `${days} days ago` : `${days} gün önce`;
}
