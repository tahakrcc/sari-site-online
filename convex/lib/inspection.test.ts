import { describe, expect, it } from 'vitest';

import { BODY_PARTS, synthesizeCondition } from './inspection';
import { vehiclePartIds } from '../../shared/vehicleParts';

describe('vehicle condition synthesis', () => {
  it('returns the same hidden condition for the same vehicle', () => {
    const vehicle = { gameId: 'SSO-TEST-0001', rarity: 'standard', mileage: 124_000 };
    expect(synthesizeCondition(vehicle)).toEqual(synthesizeCondition(vehicle));
  });

  it('uses the category-specific catalog for non-car vehicles', () => {
    const motorcycleParts = vehiclePartIds('motorcycle');
    for (let index = 0; index < 80; index += 1) {
      const condition = synthesizeCondition({
        gameId: `SSO-MOTO-${index}`,
        rarity: 'standard',
        mileage: 90_000,
        category: 'motorcycle',
      });
      const allParts = [...condition.paintedParts, ...condition.replacedParts];
      expect(allParts.every((part) => motorcycleParts.includes(part))).toBe(true);
    }
  });

  it('produces damaged vehicles in a generated fleet', () => {
    const fleet = Array.from({ length: 80 }, (_, index) =>
      synthesizeCondition({
        gameId: `SSO-FLEET-${String(index).padStart(4, '0')}`,
        rarity: 'standard',
        mileage: 20_000 + index * 2_000,
      }),
    );

    expect(fleet.some((condition) => condition.paintedParts.length > 0)).toBe(true);
    expect(fleet.some((condition) => condition.replacedParts.length > 0)).toBe(true);
    expect(fleet.some((condition) => condition.damageRecord > 0)).toBe(true);
  });

  it('uses known body parts without conflicting painted and replaced states', () => {
    for (let index = 0; index < 100; index += 1) {
      const condition = synthesizeCondition({
        gameId: `SSO-CHECK-${index}`,
        rarity: 'standard',
        mileage: 160_000,
      });
      const allParts = [...condition.paintedParts, ...condition.replacedParts];
      expect(allParts.every((part) => BODY_PARTS.includes(part))).toBe(true);
      expect(new Set(allParts).size).toBe(allParts.length);
    }
  });
});
