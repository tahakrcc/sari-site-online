import { describe, expect, it } from 'vitest';

import { isListingPromoted, promotionRemainingLabel } from './promotion';

describe('ilan öne çıkarma süresi', () => {
  it('bitiş anında promosyonu pasif sayar', () => {
    const expiresAt = Date.UTC(2026, 7, 26, 12, 0, 0);
    const listing = { promotionExpiresAt: new Date(expiresAt).toISOString() };
    expect(isListingPromoted(listing, expiresAt - 1)).toBe(true);
    expect(isListingPromoted(listing, expiresAt)).toBe(false);
  });

  it('geçerli süre bilgisi varsa eski featured değerinin önüne geçirir', () => {
    expect(isListingPromoted({ featured: true, promotionExpiresAt: '2026-08-26T12:00:00.000Z' }, Date.UTC(2026, 7, 26, 13))).toBe(false);
  });

  it('kalan süreyi saat dakika saniye olarak gösterir', () => {
    const now = Date.UTC(2026, 7, 26, 12, 0, 0);
    expect(promotionRemainingLabel('2026-08-26T14:05:09.000Z', now)).toBe('02:05:09');
    expect(promotionRemainingLabel('2026-08-26T12:00:00.000Z', now)).toBeNull();
  });
});
