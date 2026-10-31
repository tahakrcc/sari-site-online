import { describe, expect, it } from 'vitest';
import type { BrokerageSaleClaim } from './brokerageSaleClaims';
import { buyerAcceptsInspectionAppeal, buyerInspectionChoice, inspectSaleClaim, inspectedTopicAssessment, saleInspectionScope } from './brokerageSaleInspection';

const claim: BrokerageSaleClaim = { mileage: 80_000, damageClass: 'none',
  paintedParts: [], replacedParts: [], damagedParts: [], structuralCondition: 'intact',
  airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };
const truth = { mileage: 140_000, damageClass: 'heavy' as const, paintedParts: ['hood'],
  replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: 'repaired' as const,
  airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75,
  conditionKnown: true };

describe('sale buyer inspection visibility', () => {
  it('reveals only visible body fields in a visual check', () => {
    const result = inspectSaleClaim('visual', claim, truth);
    expect(result.observed).toEqual(['paintedParts', 'damagedParts']);
    expect(result.contradictions).toEqual(['paintedParts', 'damagedParts']);
    expect(result.ratings).not.toHaveProperty('replacedParts');
    expect(result.ratings).not.toHaveProperty('airbagStatus');
    expect(inspectedTopicAssessment('body', result)).toBe('misleading');
    expect(inspectedTopicAssessment('damage', result)).toBeNull();
    expect(inspectedTopicAssessment('mechanical', result)).toBeNull();
  });

  it('uses record scope for mileage and registered damage, not hidden mechanics', () => {
    expect(saleInspectionScope('records')).toEqual(['mileage', 'damageClass']);
    expect(inspectSaleClaim('records', claim, truth).contradictions).toEqual(['mileage', 'damageClass']);
    expect(inspectSaleClaim('comprehensive', claim, truth).contradictions).toContain('airbagStatus');
  });

  it('does not invent clean condition when the real condition record is missing', () => {
    const result = inspectSaleClaim('comprehensive', claim, { ...truth, conditionKnown: false });
    expect(result.observed).toEqual(['mileage']);
    expect(result.unresolved).toContain('damageClass');
    expect(result.contradictions).toEqual(['mileage']);
  });

  it('keeps buyer method predictable while expensive or suspicious cars receive deeper checks', () => {
    expect(buyerInspectionChoice({ buyer: 'emre', askingPrice: 800_000,
      marketValue: 800_000, trust: 50 })).toBe('visual');
    expect(buyerInspectionChoice({ buyer: 'murat', askingPrice: 800_000,
      marketValue: 800_000, trust: 50 })).toBe('comprehensive');
    expect(buyerInspectionChoice({ buyer: 'kemal', askingPrice: 1_100_000,
      marketValue: 800_000, trust: 50 })).toBe('comprehensive');
  });

  it('makes persuasion depend on the buyer instead of always succeeding or failing', () => {
    expect(buyerAcceptsInspectionAppeal('hasan', 58)).toBe(true);
    expect(buyerAcceptsInspectionAppeal('murat', 58)).toBe(false);
  });

  it('honors versioned buyer preferences and keeps the deeper-check safeguards', () => {
    const settings = { saleInspectionPremiumPercent: 150, saleInspectionLowTrustThreshold: 30,
      saleInspectionMethods: { emre: 'records', kemal: 'visual', murat: 'visual',
        selim: 'records', hasan: 'comprehensive', orhan: 'visual' } as const };
    expect(buyerInspectionChoice({ buyer: 'kemal', askingPrice: 1_100_000,
      marketValue: 800_000, trust: 50 }, settings)).toBe('visual');
    expect(buyerInspectionChoice({ buyer: 'kemal', askingPrice: 1_300_000,
      marketValue: 800_000, trust: 50 }, settings)).toBe('comprehensive');
    expect(buyerInspectionChoice({ buyer: 'orhan', askingPrice: 800_000,
      marketValue: 800_000, trust: 20 }, settings)).toBe('comprehensive');
    expect(buyerAcceptsInspectionAppeal('hasan', 58, {
      emre: 65, kemal: 58, murat: 70, selim: 72, hasan: 60, orhan: 62,
    })).toBe(false);
  });
});
