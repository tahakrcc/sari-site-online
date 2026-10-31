import type { BrokerageSaleClaim, ClaimAssessment } from './brokerageSaleClaims';
import { assessBrokerageSaleClaim } from './brokerageSaleClaims';

export type SaleInspectionKind = 'visual' | 'records' | 'comprehensive';
type Buyer = 'emre' | 'kemal' | 'murat' | 'selim' | 'hasan' | 'orhan';
export const DEFAULT_SALE_INSPECTION_METHODS: Record<Buyer, SaleInspectionKind> = {
  emre: 'visual', kemal: 'records', murat: 'comprehensive',
  selim: 'comprehensive', hasan: 'visual', orhan: 'records',
};
export const DEFAULT_SALE_APPEAL_TRUST: Record<Buyer, number> = {
  emre: 65, kemal: 58, murat: 70, selim: 72, hasan: 54, orhan: 62,
};
type ConditionTruth = Parameters<typeof assessBrokerageSaleClaim>[1];
type ClaimField = keyof BrokerageSaleClaim;

const scopes: Record<SaleInspectionKind, readonly ClaimField[]> = {
  visual: ['paintedParts', 'damagedParts'],
  records: ['mileage', 'damageClass'],
  comprehensive: ['mileage', 'damageClass', 'paintedParts', 'replacedParts',
    'damagedParts', 'structuralCondition', 'airbagStatus', 'enginePercent', 'transmissionPercent'],
};

export function saleInspectionScope(kind: SaleInspectionKind): readonly ClaimField[] {
  return scopes[kind];
}

export function inspectSaleClaim(kind: SaleInspectionKind, claim: BrokerageSaleClaim, truth: ConditionTruth) {
  const assessment = assessBrokerageSaleClaim(claim, truth).fields;
  const observed = scopes[kind].filter(field => field === 'mileage' || truth.conditionKnown === true);
  const contradictions = observed.filter(field => assessment[field] === 'misleading');
  const unresolved = scopes[kind].filter(field => !observed.includes(field));
  const ratings: Partial<Record<ClaimField, ClaimAssessment>> = {};
  for (const field of observed) ratings[field] = assessment[field];
  return { kind, observed, contradictions, unresolved, ratings };
}

export function inspectedTopicAssessment(topic: 'opening' | 'mileage' | 'body' | 'damage' | 'mechanical' | 'evidence',
  inspection: ReturnType<typeof inspectSaleClaim>): ClaimAssessment | null {
  const fields: Record<typeof topic, readonly ClaimField[]> = {
    opening: [], mileage: ['mileage'], body: ['paintedParts', 'replacedParts', 'damagedParts'],
    damage: ['damageClass', 'structuralCondition', 'airbagStatus'],
    mechanical: ['enginePercent', 'transmissionPercent'], evidence: [],
  };
  const observed = fields[topic].filter(field => inspection.observed.includes(field));
  if (!observed.length) return null;
  const ratings = observed.map(field => inspection.ratings[field]);
  if (ratings.includes('misleading')) return 'misleading';
  if (ratings.includes('incomplete')) return 'incomplete';
  if (ratings.includes('unverifiable')) return 'unverifiable';
  return 'truthful';
}

export function buyerInspectionChoice(args: { buyer: Buyer;
  askingPrice: number; marketValue: number; trust: number },
  settings?: { saleInspectionPremiumPercent?: number; saleInspectionLowTrustThreshold?: number;
    saleInspectionMethods?: Record<Buyer, SaleInspectionKind> }): SaleInspectionKind {
  const premium = args.askingPrice > args.marketValue * (settings?.saleInspectionPremiumPercent ?? 120) / 100;
  if (premium && args.buyer !== 'emre') return 'comprehensive';
  if (args.trust < (settings?.saleInspectionLowTrustThreshold ?? 25) && args.buyer !== 'emre') return 'comprehensive';
  return (settings?.saleInspectionMethods ?? DEFAULT_SALE_INSPECTION_METHODS)[args.buyer];
}

export function buyerAcceptsInspectionAppeal(buyer: Buyer,
  trust: number, thresholds?: Record<Buyer, number>): boolean {
  return trust >= (thresholds ?? DEFAULT_SALE_APPEAL_TRUST)[buyer];
}
