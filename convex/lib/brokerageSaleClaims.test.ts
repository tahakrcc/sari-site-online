import { describe, expect, it } from 'vitest';
import { assessBrokerageSaleClaim, validateBrokerageSaleClaim, type BrokerageSaleClaim } from './brokerageSaleClaims';

const truth = { mileage: 148_000, damageClass: 'heavy' as const, paintedParts: ['hood'],
  replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: 'repaired' as const,
  airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75, conditionKnown: true };
const honest: BrokerageSaleClaim = { mileage: truth.mileage, damageClass: truth.damageClass,
  paintedParts: truth.paintedParts, replacedParts: truth.replacedParts,
  damagedParts: truth.damagedParts, structuralCondition: truth.structuralCondition,
  airbagStatus: truth.airbagStatus, enginePercent: truth.enginePercent,
  transmissionPercent: truth.transmissionPercent };

describe('NPC sale declarations', () => {
  it('separates an honest statement from omissions and false claims', () => {
    expect(assessBrokerageSaleClaim(honest, truth).overall).toBe('truthful');
    const partial = { ...honest, replacedParts: null, damagedParts: null };
    expect(assessBrokerageSaleClaim(partial, truth)).toMatchObject({ overall: 'incomplete',
      fields: { replacedParts: 'incomplete', damagedParts: 'incomplete' } });
    const falseStatement = { ...honest, damageClass: 'none' as const, replacedParts: [] };
    expect(assessBrokerageSaleClaim(falseStatement, truth)).toMatchObject({ overall: 'misleading',
      fields: { damageClass: 'misleading', replacedParts: 'misleading' } });
  });

  it('never treats missing condition records as clean', () => {
    const unknownTruth = { ...truth, conditionKnown: false, damageClass: null,
      paintedParts: [], replacedParts: [], damagedParts: [] };
    expect(assessBrokerageSaleClaim({ ...honest, damageClass: 'none', replacedParts: [] }, unknownTruth))
      .toMatchObject({ overall: 'unverifiable', fields: { damageClass: 'unverifiable', replacedParts: 'unverifiable' } });
  });

  it('rejects invalid mileage, percentages, and duplicate part claims', () => {
    expect(() => validateBrokerageSaleClaim({ ...honest, mileage: -1 })).toThrow('BROKERAGE_INVALID_DECLARATION');
    expect(() => validateBrokerageSaleClaim({ ...honest, enginePercent: 101 })).toThrow('BROKERAGE_INVALID_DECLARATION');
    expect(() => validateBrokerageSaleClaim({ ...honest, paintedParts: ['hood', 'hood'] })).toThrow('BROKERAGE_INVALID_DECLARATION');
  });
});
