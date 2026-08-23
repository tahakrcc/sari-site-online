import { describe, expect, test } from 'vitest';
import { normalizeUsername, usernamePolicyError } from '../../shared/usernamePolicy';

describe('username policy', () => {
  test('normalizes casing and whitespace', () => {
    expect(normalizeUsername('  TK_Galeri  ')).toBe('tk_galeri');
  });

  test.each(['a', 'kullanici-adi', 'kullanıcı', 'a'.repeat(21)])('rejects invalid username %s', (username) => {
    expect(usernamePolicyError(username)).not.toBeNull();
  });

  test.each(['tk', 'tk_galeri', 'oyuncu123'])('accepts valid username %s', (username) => {
    expect(usernamePolicyError(username)).toBeNull();
  });
});
