import { expect, it } from 'vitest';
import { matches } from '../pages/Community';

it('oyuncu aramasında Türkçe harfleri ve kullanıcı adını işler', () => {
  expect(matches('  @DEMO0 ', 'Deniz', 'demo0')).toBe(true);
  expect(matches('İLAN', 'İlan süresi')).toBe(true);
  expect(matches('ege', 'Deniz', 'demo0')).toBe(false);
});
