import { describe, expect, it } from 'vitest';
import { saleStockConditionEligible, saleStockListingPrice,
  saleStockResalePrice } from './brokerageSaleStockRules';

describe('NPC sale stock policy', () => {
  it('never publishes vehicles that require repair or have serious damage', () => {
    expect(saleStockConditionEligible({ drivability: 'requires_repair',
      damageClass: 'light', damagedParts: [] })).toBe(false);
    expect(saleStockConditionEligible({ drivability: 'drivable',
      damageClass: 'heavy', damagedParts: [] })).toBe(false);
    expect(saleStockConditionEligible(null)).toBe(false);
    expect(saleStockConditionEligible({ drivability: 'drivable', damageClass: 'none' })).toBe(false);
  });

  it('applies published condition and listing-price limits', () => {
    const medium = { drivability: 'drivable' as const,
      damageClass: 'medium' as const, damagedParts: ['hood'] };
    expect(saleStockConditionEligible(medium)).toBe(false);
    expect(saleStockConditionEligible({ ...medium, damagedParts: [] })).toBe(true);
    expect(saleStockConditionEligible({ ...medium, damagedParts: [] },
      { saleStockMaxDamageClass: 'light' })).toBe(false);
    expect(saleStockListingPrice(800_000, { saleStockListingPercent: 110 })).toBe(880_000);
    expect(saleStockListingPrice(800_000)).toBe(816_000);
  });
  it('keeps an underpriced buy-back candidate in stock', () => {
    expect(saleStockResalePrice(800_000, 760_000, { saleStockListingPercent: 80 })).toBeNull();
    expect(saleStockResalePrice(800_000, 760_000, { saleStockListingPercent: 110 })).toBe(880_000);
  });
});
