import { expect, it } from 'vitest';
import { canonicalCity } from './city';
it('canonicalizes Turkish and ASCII city spellings without inventing unknown cities', () => {
  for (const city of ['istanbul', 'İSTANBUL', ' Istanbul ']) expect(canonicalCity(city)).toBe('İstanbul');
  expect(canonicalCity('sanliurfa')).toBe('Şanlıurfa');
  expect(canonicalCity('ığdır')).toBe('Iğdır');
  expect(canonicalCity('unknown')).toBe('unknown');
});
