import { describe, expect, it } from 'vitest';

import { changePasswordPolicyError, MIN_PASSWORD_LENGTH, passwordPolicyError } from '../../shared/passwordPolicy';

describe('password policy', () => {
  it('requires a sufficiently long password', () => {
    expect(passwordPolicyError('Abc123')).toContain(String(MIN_PASSWORD_LENGTH));
  });

  it('requires both letters and numbers', () => {
    expect(passwordPolicyError('Abcdefghijk!')).toContain('rakam');
    expect(passwordPolicyError('12345678901')).toContain('harf');
  });

  it('accepts a strong password', () => {
    expect(passwordPolicyError('Guvenli1234!')).toBeNull();
  });

  it('accepts exactly eight characters and rejects seven', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(passwordPolicyError('Aa12!?xy')).toBeNull();
    expect(passwordPolicyError('Aa12!?x')).toContain('8');
  });

  it('applies the same policy while changing a password', () => {
    expect(changePasswordPolicyError('Eski123456', 'Kisa1')).toContain(String(MIN_PASSWORD_LENGTH));
    expect(changePasswordPolicyError('Eski123456!', 'YeniGuvenli123!')).toBeNull();
  });

  it('rejects reusing the current password', () => {
    expect(changePasswordPolicyError('AyniSifre123!', 'AyniSifre123!')).toContain('aynı olamaz');
  });
});
