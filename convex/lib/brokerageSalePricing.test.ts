import { describe, expect, it } from 'vitest';
import { evaluateSaleCounter, salePriceBounds } from './brokerageSalePricing';
import { saleStockConditionEligible, saleStockResalePrice } from './brokerageSaleStockRules';
import { quickSellPrice } from '../../shared/quickSell';

const truth = { mileage: 140_000, marketValue: 800_000, acquisitionPrice: 600_000,
  damageClass: 'heavy' as const, paintedParts: ['hood'], replacedParts: ['door'],
  damagedParts: ['roof'], enginePercent: 70, transmissionPercent: 75,
  drivability: 'requires_repair' as const };
const claim = { mileage: 140_000, damageClass: 'none' as const, paintedParts: [],
  replacedParts: [], damagedParts: [], structuralCondition: 'intact' as const,
  airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };

describe('NPC sale price boundaries', () => {
  it('uses the configured buyer budget only for new offers', () => {
    const input = { buyer: 'murat' as const, askingPrice: 850_000, claim, truth,
      observedFields: [] as string[], trust: 58, bargainingSkill: 1 };
    expect(salePriceBounds({ ...input, budgetPercent: 105 }).ceiling)
      .toBeGreaterThan(salePriceBounds({ ...input, budgetPercent: 70 }).ceiling);
    expect(() => salePriceBounds({ ...input, budgetPercent: 121 })).toThrow('BROKERAGE_INVALID_PRICING');
  });
  it('prices only known damage and lowers the ceiling after a relevant inspection', () => {
    const hidden = salePriceBounds({ buyer: 'murat', askingPrice: 850_000,
      claim, truth, observedFields: [], trust: 58, bargainingSkill: 1 });
    const checked = salePriceBounds({ buyer: 'murat', askingPrice: 850_000,
      claim, truth, observedFields: ['damageClass', 'paintedParts', 'replacedParts',
        'damagedParts', 'enginePercent', 'transmissionPercent'], trust: 58, bargainingSkill: 1 });
    expect(hidden.ceiling).toBeGreaterThan(checked.ceiling);
    expect(hidden.ceiling).toBeLessThanOrEqual(850_000);
    expect(salePriceBounds({ buyer: 'murat', askingPrice: 850_000, claim,
      truth: { ...truth, acquisitionPrice: 100_000 }, observedFields: [], trust: 58,
      bargainingSkill: 1 }).ceiling).toBe(hidden.ceiling);
    expect(hidden.openingOffer).toBeLessThan(hidden.ceiling);
  });

  it('rejects impossible prices and handles an unknown condition conservatively', () => {
    const unknown = salePriceBounds({ buyer: 'hasan', askingPrice: 700_000,
      claim: { ...claim, damageClass: null, enginePercent: null, transmissionPercent: null },
      truth, observedFields: [], trust: 50, bargainingSkill: 1 });
    expect(unknown.ceiling).toBeGreaterThan(0);
    expect(unknown.ceiling).toBeLessThanOrEqual(700_000);
    expect(() => salePriceBounds({ buyer: 'hasan', askingPrice: Number.POSITIVE_INFINITY,
      claim, truth, observedFields: [], trust: 50, bargainingSkill: 1 })).toThrow('BROKERAGE_INVALID_PRICING');
  });

  it('allows a reasonable counter but ends extreme or repeated pressure', () => {
    expect(evaluateSaleCounter({ currentOffer: 500_000, ceiling: 600_000,
      sellerPrice: 540_000, askingPrice: 850_000, round: 0,
      repeats: 0, trust: 60, patience: 80 }).outcome).toBe('agreed');
    expect(evaluateSaleCounter({ currentOffer: 500_000, ceiling: 600_000,
      sellerPrice: 800_000, askingPrice: 850_000, round: 0,
      repeats: 0, trust: 60, patience: 80 }).outcome).toBe('countered');
    expect(evaluateSaleCounter({ currentOffer: 500_000, ceiling: 600_000,
      sellerPrice: 850_000, askingPrice: 850_000, round: 0,
      repeats: 0, trust: 60, patience: 80 }).outcome).toBe('buyer_left');
    expect(() => evaluateSaleCounter({ currentOffer: 500_000, ceiling: 600_000,
      sellerPrice: -1, askingPrice: 850_000, round: 0,
      repeats: 0, trust: 60, patience: 80 })).toThrow('BROKERAGE_INVALID_COUNTER_PRICE');
  });

  it('keeps the configured buyer and stock price matrix free of a profitable buy-back loop', () => {
    const buyers = ['emre', 'kemal', 'murat', 'selim', 'hasan', 'orhan'] as const;
    const damages = ['none', 'light', 'medium', 'heavy', 'total_loss'] as const;
    const disclosure = ['truthful', 'incomplete', 'misleading'] as const;
    let checked = 0;
    for (const buyer of buyers) for (const damageClass of damages)
      for (const mode of disclosure) for (const repaired of [false, true])
        for (const budgetPercent of [50, 120])
        for (const listingPercent of [80, 150]) {
          const currentTruth = { ...truth, damageClass,
            damagedParts: repaired || damageClass === 'none' ? [] : ['roof'],
            drivability: damageClass === 'heavy' || damageClass === 'total_loss'
              ? 'requires_repair' as const : 'drivable' as const };
          const currentClaim = { ...claim,
            damageClass: mode === 'truthful' ? damageClass : mode === 'incomplete' ? null : 'none' as const,
            damagedParts: mode === 'truthful' ? currentTruth.damagedParts : mode === 'incomplete' ? null : [] };
          const offer = salePriceBounds({ buyer, askingPrice: 1_500_000, claim: currentClaim,
            truth: currentTruth, observedFields: mode === 'truthful' ? ['damageClass', 'damagedParts'] : [],
            trust: mode === 'misleading' ? 30 : 80, bargainingSkill: 10, budgetPercent });
          expect(offer.openingOffer).toBeGreaterThan(0);
          expect(offer.ceiling).toBeGreaterThanOrEqual(offer.openingOffer);
          expect(offer.ceiling).toBeLessThanOrEqual(1_500_000);
          const eligible = saleStockConditionEligible({ drivability: currentTruth.drivability,
            damageClass, damagedParts: currentTruth.damagedParts });
          const resale = eligible ? saleStockResalePrice(800_000, offer.ceiling,
            { saleStockListingPercent: listingPercent }) : null;
          if (resale !== null) {
            expect(resale).toBeGreaterThanOrEqual(Math.ceil(offer.ceiling * 1.1));
            expect(quickSellPrice(800_000, resale)).toBeLessThan(resale);
          }
          checked++;
        }
    expect(checked).toBe(720);
  });
});
