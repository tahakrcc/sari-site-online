import type { BrokerageSaleClaim } from './brokerageSaleClaims';
import type { SaleBuyer } from './brokerageSaleDialogue';

type PriceField = 'damageClass' | 'paintedParts' | 'replacedParts' | 'damagedParts'
  | 'enginePercent' | 'transmissionPercent';
type Truth = Pick<BrokerageSaleClaim, PriceField> & { mileage: number; marketValue: number; acquisitionPrice: number | null;
  drivability: 'drivable' | 'requires_repair' | 'scrap' | null };

const buyerBudget: Record<SaleBuyer, number> = {
  emre: .87, kemal: .90, murat: .91, selim: .86, hasan: .89, orhan: .83,
};
const damageFactor = { none: 1, light: .94, medium: .82, heavy: .67, total_loss: .44 };

export function salePriceBounds(input: { buyer: SaleBuyer; askingPrice: number;
  claim: BrokerageSaleClaim; truth: Truth; observedFields: readonly string[];
  trust: number; bargainingSkill: number; budgetPercent?: number }) {
  const { truth, claim } = input;
  if (![input.askingPrice, truth.marketValue, input.trust, input.bargainingSkill].every(Number.isFinite)
    || !Number.isSafeInteger(input.askingPrice) || input.askingPrice < 1
    || !Number.isSafeInteger(truth.marketValue) || truth.marketValue < 1)
    throw new Error('BROKERAGE_INVALID_PRICING');
  const observed = new Set(input.observedFields);
  const read = <K extends PriceField>(field: K): BrokerageSaleClaim[K] =>
    observed.has(field) ? (truth[field] as BrokerageSaleClaim[K]) : claim[field];
  const damage = read('damageClass');
  const painted = read('paintedParts'), replaced = read('replacedParts'), damaged = read('damagedParts');
  const bodyPenalty = Math.max(.68, 1 - (painted?.length ?? 0) * .012
    - (replaced?.length ?? 0) * .028 - (damaged?.length ?? 0) * .04);
  const engine = read('enginePercent'), transmission = read('transmissionPercent');
  const mechanical = (Math.max(0, Math.min(100, engine ?? 85))
    + Math.max(0, Math.min(100, transmission ?? 85))) / 200;
  const knowsDrivability = observed.has('enginePercent') && observed.has('transmissionPercent');
  const drivePenalty = knowsDrivability && truth.drivability === 'scrap' ? .55
    : knowsDrivability && truth.drivability === 'requires_repair' ? .84 : 1;
  const perceivedValue = Math.max(1, Math.round(truth.marketValue
    * (damage ? damageFactor[damage] : .84) * bodyPenalty
    * (.76 + mechanical * .24) * drivePenalty));
  const trustFactor = .9 + Math.max(0, Math.min(100, input.trust)) / 500;
  const skillFactor = 1 + Math.max(0, Math.min(9, input.bargainingSkill - 1)) * .005;
  const budgetFactor = input.budgetPercent === undefined ? buyerBudget[input.buyer] : input.budgetPercent / 100;
  if (input.budgetPercent !== undefined && (!Number.isSafeInteger(input.budgetPercent)
    || input.budgetPercent < 50 || input.budgetPercent > 120))
    throw new Error('BROKERAGE_INVALID_PRICING');
  const ceiling = Math.max(1, Math.min(input.askingPrice,
    Math.round(perceivedValue * budgetFactor * trustFactor * skillFactor)));
  const openingOffer = Math.max(1, Math.min(ceiling, Math.round(ceiling * .82)));
  return { openingOffer, ceiling, perceivedValue };
}

export function evaluateSaleCounter(input: { currentOffer: number; ceiling: number;
  sellerPrice: number; askingPrice: number; round: number; repeats: number;
  trust: number; patience: number }) {
  if (!Number.isSafeInteger(input.sellerPrice) || input.sellerPrice < 1
    || input.sellerPrice > input.askingPrice || input.sellerPrice <= input.currentOffer)
    throw new Error('BROKERAGE_INVALID_COUNTER_PRICE');
  const patience = Math.max(0, input.patience - (input.repeats ? 28 : 12));
  if (input.round >= 3 || input.repeats >= 2 || patience === 0
    || input.sellerPrice > input.ceiling * 1.35)
    return { outcome: 'buyer_left' as const, buyerOffer: input.currentOffer, patience };
  if (input.sellerPrice <= input.ceiling
    && input.sellerPrice <= input.currentOffer * (input.trust >= 60 ? 1.16 : 1.10))
    return { outcome: 'agreed' as const, buyerOffer: input.sellerPrice, patience };
  const step = Math.max(1, Math.round((input.ceiling - input.currentOffer) * .48));
  const next = Math.min(input.ceiling, input.currentOffer + step);
  if (next <= input.currentOffer) return { outcome: 'buyer_left' as const,
    buyerOffer: input.currentOffer, patience };
  return { outcome: 'countered' as const, buyerOffer: next, patience };
}
