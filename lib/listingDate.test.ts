import { describe, expect, it } from 'vitest';
import { formatListingPublishedAt } from './dateTime';

describe('ilan kartı yayın tarihi', () => {
  it('eski Şimdi etiketini gerçek yayın zamanı ile değiştirir', () => {
    expect(formatListingPublishedAt('2026-10-11T20:30:00.000Z', 'Şimdi')).toBe('11 Ekim 2026 23:30');
  });
  it('eski veri zaman içermiyorsa güvenli etiketi kullanır', () => {
    expect(formatListingPublishedAt(undefined, 'Şimdi')).toBe('Şimdi');
  });
});
