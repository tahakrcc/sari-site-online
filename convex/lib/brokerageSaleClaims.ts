import { v, type Infer } from 'convex/values';

const damageClass = v.union(v.literal('none'), v.literal('light'), v.literal('medium'),
  v.literal('heavy'), v.literal('total_loss'));
const structuralCondition = v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged'));

/** Null means "I am not making a claim". An empty parts list means "there are none". */
export const brokerageSaleClaim = v.object({
  mileage: v.union(v.number(), v.null()),
  damageClass: v.union(damageClass, v.null()),
  paintedParts: v.union(v.array(v.string()), v.null()),
  replacedParts: v.union(v.array(v.string()), v.null()),
  damagedParts: v.union(v.array(v.string()), v.null()),
  structuralCondition: v.union(structuralCondition, v.null()),
  airbagStatus: v.union(v.string(), v.null()),
  enginePercent: v.union(v.number(), v.null()),
  transmissionPercent: v.union(v.number(), v.null()),
});

export type BrokerageSaleClaim = Infer<typeof brokerageSaleClaim>;
export type ClaimAssessment = 'truthful' | 'incomplete' | 'misleading' | 'unverifiable';
type Truth = Omit<BrokerageSaleClaim, 'mileage' | 'paintedParts' | 'replacedParts' | 'damagedParts'> & {
  mileage: number;
  paintedParts: string[];
  replacedParts: string[];
  damagedParts: string[];
  conditionKnown?: boolean;
};

function validParts(parts: string[] | null): boolean {
  return parts === null || (parts.length <= 64 && new Set(parts).size === parts.length
    && parts.every(part => part.length > 0 && part.length <= 64 && part.trim() === part));
}

export function validateBrokerageSaleClaim(claim: BrokerageSaleClaim): void {
  if (claim.mileage !== null && (!Number.isSafeInteger(claim.mileage) || claim.mileage < 0 || claim.mileage > 5_000_000))
    throw new Error('BROKERAGE_INVALID_DECLARATION');
  for (const key of ['paintedParts', 'replacedParts', 'damagedParts'] as const) {
    if (!validParts(claim[key])) throw new Error('BROKERAGE_INVALID_DECLARATION');
  }
  for (const key of ['enginePercent', 'transmissionPercent'] as const) {
    const value = claim[key];
    if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > 100))
      throw new Error('BROKERAGE_INVALID_DECLARATION');
  }
  if (claim.airbagStatus !== null && (claim.airbagStatus.length < 1 || claim.airbagStatus.length > 80))
    throw new Error('BROKERAGE_INVALID_DECLARATION');
}

function valueAssessment<T>(claim: T | null, truth: T | null): ClaimAssessment {
  if (claim === null) return 'incomplete';
  if (truth === null) return 'unverifiable';
  return claim === truth ? 'truthful' : 'misleading';
}

function partsAssessment(claim: string[] | null, truth: string[] | null): ClaimAssessment {
  if (claim === null) return 'incomplete';
  if (truth === null) return 'unverifiable';
  const actual = new Set(truth), stated = new Set(claim);
  if (claim.some(part => !actual.has(part)) || (claim.length === 0 && truth.length > 0)) return 'misleading';
  return actual.size === stated.size ? 'truthful' : 'incomplete';
}

export function assessBrokerageSaleClaim(claim: BrokerageSaleClaim, truth: Truth) {
  const conditionKnown = truth.conditionKnown === true;
  const fields = {
    mileage: valueAssessment(claim.mileage, truth.mileage),
    damageClass: valueAssessment(claim.damageClass, conditionKnown ? truth.damageClass : null),
    paintedParts: partsAssessment(claim.paintedParts, conditionKnown ? truth.paintedParts : null),
    replacedParts: partsAssessment(claim.replacedParts, conditionKnown ? truth.replacedParts : null),
    damagedParts: partsAssessment(claim.damagedParts, conditionKnown ? truth.damagedParts : null),
    structuralCondition: valueAssessment(claim.structuralCondition, conditionKnown ? truth.structuralCondition : null),
    airbagStatus: valueAssessment(claim.airbagStatus, conditionKnown ? truth.airbagStatus : null),
    enginePercent: valueAssessment(claim.enginePercent, conditionKnown ? truth.enginePercent : null),
    transmissionPercent: valueAssessment(claim.transmissionPercent, conditionKnown ? truth.transmissionPercent : null),
  };
  const values = Object.values(fields);
  const overall: ClaimAssessment = values.includes('misleading') ? 'misleading'
    : values.includes('incomplete') ? 'incomplete'
      : values.includes('unverifiable') ? 'unverifiable' : 'truthful';
  return { fields, overall };
}
