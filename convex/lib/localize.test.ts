import { describe, expect, it } from 'vitest';

import { translateRuntimeText } from '../../lib/localize';

describe('player-facing localization', () => {
  it('keeps Turkish text unchanged in Turkish', () => {
    expect(translateRuntimeText('İlan Detayı', 'tr')).toBe('İlan Detayı');
  });

  it('translates exact labels and preserves surrounding whitespace', () => {
    expect(translateRuntimeText('  İlan Detayı  ', 'en')).toBe('  Listing Details  ');
    expect(translateRuntimeText('TEKLİF GÖNDER', 'en')).toBe('SEND OFFER');
  });

  it('translates dynamic messages without changing their values', () => {
    expect(translateRuntimeText('3 gün 5 saat kaldı', 'en')).toBe('3 days 5 hours remaining');
    expect(translateRuntimeText('Seviye 8 · 12 puan', 'en')).toBe('Level 8 · 12 points');
    expect(translateRuntimeText('12 dakika önce', 'en')).toBe('12 minutes ago');
  });

  it('translates backend errors displayed by the shared UI layer', () => {
    expect(translateRuntimeText('İlan bulunamadı.', 'en')).toBe('Listing not found.');
    expect(translateRuntimeText('Yetersiz bakiye', 'en')).toBe('Insufficient balance');
  });
});
