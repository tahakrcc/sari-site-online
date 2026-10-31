import { describe, expect, test } from 'vitest';
import { sellerBandIndex, sellerPriceLimits, sellerReplyDelayMs } from './systemSellerPolicy';

describe('Sistem Satıcısı fiyat sınırları', () => {
  test('500 binlik pazarlıkta 450 bin karşı teklif ve 425 bin taban', () => {
    expect(sellerPriceLimits(500_000, 500_000, 500_000)).toMatchObject({ firstCounter: 450_000, floor: 425_000, band: 0 });
  });
  test('dört bandın sınırları ve pahalı araç tabanı', () => {
    expect([1_000_000, 1_000_001, 3_000_001, 5_000_001].map(sellerBandIndex)).toEqual([0, 1, 2, 3]);
    expect(sellerPriceLimits(5_000_000, 5_000_000, 5_000_000).floor).toBe(4_500_000);
    expect(sellerPriceLimits(5_000_001, 5_000_001, 5_000_001).floor).toBeGreaterThan(4_600_000);
  });
  test('piyasanın çok altındaki ilanda otomatik satış eşiği ilan fiyatını aşar', () => {
    expect(sellerPriceLimits(3_500_000, 5_000_000, 5_000_000).floor).toBeGreaterThan(3_500_000);
  });
  test('yanıt süresi 1–3 dakika içinde kalır', () => {
    for (const id of ['a', 'b', 'c', 'system-offer-123']) {
      expect(sellerReplyDelayMs(id, 60, 180)).toBeGreaterThanOrEqual(60_000);
      expect(sellerReplyDelayMs(id, 60, 180)).toBeLessThanOrEqual(180_000);
    }
  });
});
