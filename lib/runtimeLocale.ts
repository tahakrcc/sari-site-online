export type RuntimeLocale = 'tr' | 'en';

let currentLocale: RuntimeLocale = 'tr';

export function setRuntimeLocale(locale: RuntimeLocale) {
  currentLocale = locale;
}

export function getRuntimeLocale() {
  return currentLocale;
}

export function runtimeLocaleTag() {
  return currentLocale === 'en' ? 'en-US' : 'tr-TR';
}
