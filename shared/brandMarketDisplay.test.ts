import { describe, expect, it } from 'vitest';
import { brandMarketWindowConfig, minuteMarketDisplayQuote, sampleBrandMarketCandles } from './brandMarketDisplay';

describe('marka piyasası grafik aralıkları', () => {
  it('bir saat, bir gün ve üç gün aralıklarını doğru tanımlar', () => {
    expect(brandMarketWindowConfig('1h')).toMatchObject({ durationMs: 3_600_000, label: '1 SAAT' });
    expect(brandMarketWindowConfig('1d')).toMatchObject({ durationMs: 86_400_000, label: '1 GÜN' });
    expect(brandMarketWindowConfig('3d')).toMatchObject({ durationMs: 259_200_000, label: '3 GÜN' });
  });

  it('uzun geçmişi ilk ve son kayıt korunacak şekilde küçültür', () => {
    const values = Array.from({ length: 865 }, (_, index) => index);
    const sampled = sampleBrandMarketCandles(values, 49);
    expect(sampled).toHaveLength(49);
    expect(sampled[0]).toBe(0);
    expect(sampled.at(-1)).toBe(864);
    expect(new Set(sampled).size).toBe(49);
  });

  it('kısa geçmişte kayıtları değiştirmez', () => {
    expect(sampleBrandMarketCandles([1, 2, 3], 49)).toEqual([1, 2, 3]);
  });
});

describe('dakikalık marka piyasası gösterimi', () => {
  const base = { brand: 'Aurin', price: 1_030, previousClose: 1_000, updatedAt: 1_000_000 };

  it('ilk dakika dolmadan gerçek sunucu değerini gösterir', () => {
    expect(minuteMarketDisplayQuote({ ...base, now: base.updatedAt + 30_000 }))
      .toEqual({ price: 1_030, changePercent: 3, visual: false });
  });

  it('dakika değişince küçük ve deterministik bir ara hareket üretir', () => {
    const now = base.updatedAt + 90_000;
    const first = minuteMarketDisplayQuote({ ...base, now });
    const second = minuteMarketDisplayQuote({ ...base, now });
    expect(first).toEqual(second);
    expect(first.visual).toBe(true);
    expect(Math.abs(first.price / base.price - 1)).toBeGreaterThanOrEqual(0.00039);
    expect(Math.abs(first.price / base.price - 1)).toBeLessThanOrEqual(0.00161);
  });

  it('veri eskidiyse sahte canlı hareket göstermez', () => {
    expect(minuteMarketDisplayQuote({ ...base, now: base.updatedAt + 11 * 60_000 }).visual).toBe(false);
  });

  it('günlük artış ve azalış sınırını aşmaz', () => {
    const quote = minuteMarketDisplayQuote({ ...base, price: 1_100, now: base.updatedAt + 90_000 });
    expect(quote.price).toBeLessThanOrEqual(1_100);
    expect(Math.abs(quote.changePercent)).toBeLessThanOrEqual(10);
  });
});
