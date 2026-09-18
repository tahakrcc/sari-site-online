import { nameModerationError } from './nameModeration';

export const MIN_USERNAME_LENGTH = 2;
export const MAX_USERNAME_LENGTH = 20;

export function normalizeUsername(value: string): string {
  return value.trim().toLocaleLowerCase('en-US');
}

// Yalnızca FORMAT kontrolü. Girişte (login) bu kullanılır; moderasyon burada
// UYGULANMAZ — aksi halde mevcut "admin_tk" gibi hesaplar giriş yapamaz.
export function usernamePolicyError(value: string): string | null {
  const username = normalizeUsername(value);
  if (!new RegExp(`^[a-z0-9_]{${MIN_USERNAME_LENGTH},${MAX_USERNAME_LENGTH}}$`).test(username)) {
    return `Kullanıcı adı ${MIN_USERNAME_LENGTH}-${MAX_USERNAME_LENGTH} karakter olmalı; yalnızca harf, rakam ve alt çizgi (_) içerebilir.`;
  }
  return null;
}

// KAYIT / kullanıcı adı DEĞİŞİMİ için: format + moderasyon (rezerve/küfür).
// Login'de değil, yalnızca yeni isim oluşturma/değiştirme yollarında kullanılır.
export function usernameRegistrationError(value: string): string | null {
  return usernamePolicyError(value) ?? nameModerationError(normalizeUsername(value));
}

// Görünen ad politikası: 2-30 karakter + moderasyon (rezerve/küfür).
export function displayNamePolicyError(value: string): string | null {
  const name = value.trim();
  if (name.length < 2 || name.length > 30) {
    return 'Görünen ad 2-30 karakter olmalıdır.';
  }
  return nameModerationError(name);
}
