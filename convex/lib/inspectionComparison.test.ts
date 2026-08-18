import { describe, expect, it } from 'vitest';

import { compareInspection, InspectionConditionInput } from '../../lib/inspectionComparison';
import { createOriginalBodyCondition, SellerVehicleDeclaration } from '../../types/market';

const baseCondition: InspectionConditionInput = {
  paintedParts: [],
  replacedParts: [],
  damageRecord: 0,
  airbagStatus: 'original',
  mileageVerified: true,
};

function declaration(overrides: Partial<SellerVehicleDeclaration> = {}): SellerVehicleDeclaration {
  return {
    bodyParts: createOriginalBodyCondition(),
    damageRecordClaim: 0,
    airbagClaim: 'original',
    description: '',
    ...overrides,
  };
}

describe('inspection ↔ declaration comparison', () => {
  it('reports full match when declaration equals inspection', () => {
    const result = compareInspection(declaration(), baseCondition, 50_000);
    expect(result.hasDeclaration).toBe(true);
    expect(result.worseCount).toBe(0);
    expect(result.betterCount).toBe(0);
    expect(result.differences).toHaveLength(0);
    expect(result.matchCount).toBe(result.items.length);
  });

  it('flags hidden damage as "worse" when seller under-declares a body part', () => {
    const decl = declaration(); // all original
    const condition: InspectionConditionInput = { ...baseCondition, paintedParts: ['hood'], replacedParts: ['left_front_door'] };
    const result = compareInspection(decl, condition, 50_000);
    expect(result.worseCount).toBe(2);
    const hood = result.items.find((i) => i.key === 'body:hood');
    expect(hood?.status).toBe('worse');
    expect(hood?.explanation).toContain('boyalı');
  });

  it('marks over-declaration as "better" (vehicle better than stated)', () => {
    const decl = declaration({ bodyParts: { ...createOriginalBodyCondition(), hood: 'painted' } });
    const result = compareInspection(decl, baseCondition, 50_000);
    const hood = result.items.find((i) => i.key === 'body:hood');
    expect(hood?.status).toBe('better');
    expect(result.worseCount).toBe(0);
    expect(result.betterCount).toBe(1);
  });

  it('detects undisclosed damage record and airbag downgrade', () => {
    const result = compareInspection(
      declaration({ damageRecordClaim: 0, airbagClaim: 'original' }),
      { ...baseCondition, damageRecord: 60_000, airbagStatus: 'deployed' },
      50_000,
    );
    const damage = result.items.find((i) => i.key === 'damage');
    const airbag = result.items.find((i) => i.key === 'airbag');
    expect(damage?.status).toBe('worse');
    expect(airbag?.status).toBe('worse');
    expect(result.worseCount).toBeGreaterThanOrEqual(2);
  });

  it('flags unverified mileage as a discrepancy', () => {
    const result = compareInspection(declaration(), { ...baseCondition, mileageVerified: false }, 50_000);
    const mileage = result.items.find((i) => i.key === 'mileage');
    expect(mileage?.status).toBe('worse');
  });

  it('returns hasDeclaration=false when the listing has no seller declaration', () => {
    const result = compareInspection(undefined, baseCondition, 50_000);
    expect(result.hasDeclaration).toBe(false);
    expect(result.items).toHaveLength(0);
  });
});
