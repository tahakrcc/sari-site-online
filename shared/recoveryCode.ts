// Hesap kurtarma kodunun biçimi. İstemci ve sunucu aynı normalizasyonu kullanır.
//
// Crockford Base32 alfabesi kullanılır: I, L, O ve U harfleri yoktur. Böylece
// kullanıcı kodu elle yazarken 1/I/l ve 0/O karışıklığı yaşamaz; girişte bu
// karakterler sessizce doğrusuna çevrilir.
export const RECOVERY_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const RECOVERY_CODE_LENGTH = 20;
export const RECOVERY_CODE_GROUP = 5;

// 20 karakter × 5 bit = 100 bit entropi. Sunucu tarafındaki hız sınırıyla
// birlikte kaba kuvvetle bulunması pratikte imkânsızdır.
export function formatRecoveryCode(raw: string): string {
  const groups: string[] = [];
  for (let index = 0; index < raw.length; index += RECOVERY_CODE_GROUP) {
    groups.push(raw.slice(index, index + RECOVERY_CODE_GROUP));
  }
  return groups.join('-');
}

export function normalizeRecoveryCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[ILÌÍ]/g, '1')
    .replace(/[OÖ]/g, '0')
    .replace(/U/g, 'V');
}

export function recoveryCodeFormatError(value: string): string | null {
  const normalized = normalizeRecoveryCode(value);
  if (normalized.length !== RECOVERY_CODE_LENGTH) {
    return `Kurtarma kodu ${RECOVERY_CODE_LENGTH} karakter olmalı.`;
  }
  for (const character of normalized) {
    if (!RECOVERY_CODE_ALPHABET.includes(character)) return 'Kurtarma kodu geçersiz karakter içeriyor.';
  }
  return null;
}
