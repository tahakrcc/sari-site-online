import { describe, expect, it } from 'vitest';
import { ambientDailyTarget, desiredDailyReturn, nextHourlyReturn, targetPricePercent } from './brandMarketDynamics';

describe('marka piyasası günlük hareket motoru', () => {
  it('çoğu günü normal veya hareketli bantta üretir ve habersiz aşırı günlere izin verir', () => {
    const rows = Array.from({ length: 10_000 }, (_, index) => ambientDailyTarget('Aurin', `2026-${index}`));
    const normalOrActive = rows.filter(row => row.band === 'normal' || row.band === 'active').length / rows.length;
    expect(normalOrActive).toBeGreaterThan(0.76);
    expect(rows.some(row => Math.abs(row.target) >= 0.09)).toBe(true);
    expect(rows.every(row => Math.abs(row.target) <= 0.10)).toBe(true);
    expect(rows.some(row => row.target > 0)).toBe(true);
    expect(rows.some(row => row.target < 0)).toBe(true);
  });

  it('haber ve araç piyasası etkisine rağmen günlük ve saatlik sınırları korur', () => {
    const desired = desiredDailyReturn({ brand: 'Aurin', dayKey: '2026-10-08', now: Date.parse('2026-10-08T20:59:00Z'), marketSignal: 1, newsReturn: 0.05, intradayPulse: 1 });
    expect(Math.abs(desired)).toBeLessThanOrEqual(0.10);
    expect(Math.abs(nextHourlyReturn(1_000, 1_000, desired))).toBeLessThanOrEqual(0.015);
    expect(Math.abs(nextHourlyReturn(1_000, 1_000, desired, 0.04))).toBeLessThanOrEqual(0.04);
  });

  it('günün ortasında günlük hareketi sıfıra yakın bırakmaz', () => {
    const desired = desiredDailyReturn({ brand: 'Aurin', dayKey: '2026-10-08',
      now: Date.parse('2026-10-08T09:00:00Z'), marketSignal: 0,
      newsReturn: 0, intradayPulse: 0 });
    const target = ambientDailyTarget('Aurin', '2026-10-08').target;
    expect(Math.abs(desired)).toBeGreaterThan(Math.abs(target) * 0.7);
  });

  it('hedef fiyatın güncel fiyata göre yüzdesini hesaplar', () => {
    expect(targetPricePercent(1_000, 1_005)).toBeCloseTo(0.5);
    expect(targetPricePercent(1_000, 950)).toBeCloseTo(-5);
  });
});
