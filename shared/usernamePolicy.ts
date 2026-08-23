export const MIN_USERNAME_LENGTH = 2;
export const MAX_USERNAME_LENGTH = 20;

export function normalizeUsername(value: string): string {
  return value.trim().toLocaleLowerCase('en-US');
}

export function usernamePolicyError(value: string): string | null {
  const username = normalizeUsername(value);
  if (!new RegExp(`^[a-z0-9_]{${MIN_USERNAME_LENGTH},${MAX_USERNAME_LENGTH}}$`).test(username)) {
    return `Kullanıcı adı ${MIN_USERNAME_LENGTH}-${MAX_USERNAME_LENGTH} karakter olmalı; yalnızca harf, rakam ve alt çizgi (_) içerebilir.`;
  }
  return null;
}
