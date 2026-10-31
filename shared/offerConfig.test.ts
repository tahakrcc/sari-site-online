import { describe, expect, test } from 'vitest';
import { QUICK_OFFER_RATES, minimumOfferAmount, quickOfferAmount } from './offerConfig';

describe('hazır teklif tutarları', () => {
  test('üç seçenek %80, %90 ve %95 tutarlarını doldurur', () => {
    expect(QUICK_OFFER_RATES.map((rate) => quickOfferAmount(420_000, rate)))
      .toEqual([336_000, 378_000, 399_000]);
  });

  test('%80 seçimi yuvarlama yüzünden asgari teklifin altına düşmez', () => {
    const askingPrice = 420_001;
    expect(quickOfferAmount(askingPrice, 0.8)).toBeGreaterThanOrEqual(minimumOfferAmount(askingPrice));
  });
});
