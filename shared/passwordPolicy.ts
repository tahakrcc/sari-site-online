export const MIN_PASSWORD_LENGTH = 10;

export function passwordPolicyError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`;
  }
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(password) || !/[0-9]/.test(password)) {
    return 'Şifre en az bir harf ve bir rakam içermeli.';
  }
  return null;
}

export function changePasswordPolicyError(currentPassword: string, newPassword: string): string | null {
  const policyError = passwordPolicyError(newPassword);
  if (policyError) return policyError;
  if (newPassword === currentPassword) return 'Yeni şifre mevcut şifreyle aynı olamaz.';
  return null;
}
