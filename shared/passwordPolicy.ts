export const MIN_PASSWORD_LENGTH = 8;

// Şifre kuralları. Her kuralın canlı (kırmızı→yeşil) gösterimi için ayrı test'i var.
type PasswordRule = { id: string; label: string; test: (password: string) => boolean };

const RULES: PasswordRule[] = [
  { id: 'len', label: `En az ${MIN_PASSWORD_LENGTH} karakter`, test: (p) => p.length >= MIN_PASSWORD_LENGTH },
  { id: 'letter', label: 'En az 1 harf', test: (p) => /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p) },
  { id: 'upper', label: 'En az 1 büyük harf', test: (p) => /[A-ZÇĞİÖŞÜ]/.test(p) },
  { id: 'digit', label: 'En az 1 rakam', test: (p) => /[0-9]/.test(p) },
  { id: 'punct', label: 'En az 1 noktalama işareti', test: (p) => /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/.test(p) },
];

export type PasswordCheck = { id: string; label: string; ok: boolean };

// Her kuralın o anki durumunu döndürür — canlı kontrol listesi için.
export function passwordChecks(password: string): PasswordCheck[] {
  return RULES.map((rule) => ({ id: rule.id, label: rule.label, ok: rule.test(password) }));
}

export function passwordPolicyError(password: string): string | null {
  const failed = RULES.find((rule) => !rule.test(password));
  if (!failed) return null;
  if (failed.id === 'len') return `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`;
  if (failed.id === 'upper') return 'Şifre en az bir büyük harf içermeli.';
  if (failed.id === 'digit') return 'Şifre en az bir rakam içermeli.';
  if (failed.id === 'punct') return 'Şifre en az bir noktalama işareti içermeli.';
  return 'Şifre en az bir harf içermeli.';
}

export function changePasswordPolicyError(currentPassword: string, newPassword: string): string | null {
  const policyError = passwordPolicyError(newPassword);
  if (policyError) return policyError;
  if (newPassword === currentPassword) return 'Yeni şifre mevcut şifreyle aynı olamaz.';
  return null;
}
