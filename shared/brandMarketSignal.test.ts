import { describe, expect, it } from 'vitest';
import { calculateVehicleMarketSignal, type BrandActivityPoint } from './brandMarketSignal';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-10-06T12:00:00Z');

function point(daysAgo: number, overrides: Partial<BrandActivityPoint> = {}): BrandActivityPoint {
  return {
    bucketAt: now - daysAgo * DAY,
    weightedSales: 2,
    grossSales: 2_000_000,
    priceRatioWeight: 2,
    weightedPriceRatioTotal: 2,
    listingDurationWeight: 2,
    weightedListingDurationHours: 96,
    ...overrides,
  };
}

describe('araç piyasası marka sinyali', () => {
  it('veri yokken yapay hareket üretmez', () => {
    const result = calculateVehicleMarketSignal({ brandPoints: [], globalPoints: [], brandActiveListings: 0, globalActiveListings: 0, now });
    expect(result.signal).toBe(0);
    expect(result.confidence).toBe(0);
  });

  it('referansın üzerinde, hızlı ve artan satışlarda pozitif sinyal üretir', () => {
    const baseline = [point(2), point(3), point(4), point(5), point(6), point(6.5)];
    const strongRecent = point(0, {
      weightedSales: 8,
      grossSales: 9_000_000,
      priceRatioWeight: 8,
      weightedPriceRatioTotal: 8.8,
      listingDurationWeight: 8,
      weightedListingDurationHours: 96,
    });
    const result = calculateVehicleMarketSignal({
      brandPoints: [...baseline, strongRecent],
      globalPoints: [...baseline, point(0, { weightedSales: 4, listingDurationWeight: 4, weightedListingDurationHours: 192 })],
      brandActiveListings: 8,
      globalActiveListings: 50,
      now,
    });
    expect(result.signal).toBeGreaterThan(0.4);
    expect(result.pricePressure).toBeGreaterThan(0);
    expect(result.saleSpeed).toBeGreaterThan(0);
  });

  it('indirimli ve yavaşlayan satışlarda negatif sinyal üretir', () => {
    const baseline = [point(2, { weightedSales: 4 }), point(3, { weightedSales: 4 }), point(4, { weightedSales: 4 })];
    const weakRecent = point(0, {
      weightedSales: 1,
      grossSales: 700_000,
      priceRatioWeight: 1,
      weightedPriceRatioTotal: 0.88,
      listingDurationWeight: 1,
      weightedListingDurationHours: 240,
    });
    const result = calculateVehicleMarketSignal({
      brandPoints: [...baseline, weakRecent],
      globalPoints: [...baseline, point(0, { weightedSales: 5, listingDurationWeight: 5, weightedListingDurationHours: 240 })],
      brandActiveListings: 30,
      globalActiveListings: 70,
      now,
    });
    expect(result.signal).toBeLessThan(0);
    expect(result.pricePressure).toBeLessThan(0);
  });

  it('marka verisi azken genel piyasayı daha fazla izler', () => {
    const brand = [point(0, { weightedSales: 1, priceRatioWeight: 1, weightedPriceRatioTotal: 0.9 })];
    const global = [point(0, { weightedSales: 12, priceRatioWeight: 12, weightedPriceRatioTotal: 13.2 })];
    const result = calculateVehicleMarketSignal({ brandPoints: brand, globalPoints: global, brandActiveListings: 3, globalActiveListings: 40, now });
    expect(result.confidence).toBe(0.125);
    expect(result.signal).toBeGreaterThan(0);
  });
});
