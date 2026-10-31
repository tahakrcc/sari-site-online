import { describe, expect, test } from 'vitest';
import { requiredOffer, PERSONALITY_APPROACH } from './lib/brokerageNegotiation';
import { brokerageInspectionFee } from './lib/brokerageInspection';
import { marketFee } from './lib/trade';
import { deterministicRepairRoll, totalLossRepairChance } from './lib/vehicleDamage';
import { systemBuyoutPrice } from '../shared/systemBuyout';

// Offline sensitivity scenario, NOT a published candidate pool, valuation model,
// prediction of player profit, or automatic rebalance. Step1's proposed profile
// supplies only the input bands and mutually exclusive damage-class weights.
function sample(pool: 'normal' | 'special', level: number) {
  let seed = 20261021;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const damage = [0, 0, 0, 0, 0], profits: number[] = [];
  const personalities = Object.keys(PERSONALITY_APPROACH) as (keyof typeof PERSONALITY_APPROACH)[];
  const min = pool === 'normal' ? 250000 : 500000, max = pool === 'normal' ? 1500000 : 5000000;
  for (let index = 0; index < 10000; index++) {
    const roll = random() * 100, kind = roll < 55 ? 0 : roll < 75 ? 1 : roll < 85 ? 2 : roll < 95 ? 3 : 4;
    damage[kind]++;
    const reference = Math.round(min + random() * (max - min));
    const asking = Math.round(reference * (1.05 + random() * .2)), floor = Math.round(reference * (.85 + random() * .15));
    const personality = personalities[index % personalities.length];
    // Optimistic maximum earned concessions/trust. Even this cannot guarantee profit.
    const price = requiredOffer(asking, floor, level, 30, 100, personality);
    expect(price).toBeGreaterThanOrEqual(floor); expect(price).toBeLessThanOrEqual(asking);
    expect(Number.isSafeInteger(price)).toBe(true);
    expect(systemBuyoutPrice(reference, { overallPercent: 90, damageClass: 'none', repairCost: 0 }, price)).toBeLessThan(price);
    // Hypothetical player resale AT the condition-adjusted reference, with no
    // extra repairs. This optimistic simplification is explicitly not a promise.
    profits.push(reference - marketFee(reference) - price - brokerageInspectionFee('comprehensive', asking));
  }
  profits.sort((a, b) => a - b);
  return { pool, level, damage, lossCount: profits.filter(p => p < 0).length, minNet: profits[0],
    medianNet: profits[5000], maxNet: profits[9999] };
}
describe('offline brokerage balance sensitivity', () => {
  test('approved input bands preserve floor, shared risk and possible losses at every skill endpoint', () => {
    const results = [sample('normal', 1), sample('normal', 10), sample('special', 1), sample('special', 10)];
    for (const row of results) {
      for (const [i, probability] of [55, 20, 10, 10, 5].entries()) expect(Math.abs(row.damage[i] / 100 - probability)).toBeLessThan(2);
      expect(row.lossCount).toBeGreaterThan(0); expect(row.minNet).toBeLessThan(0);
    }
    expect(results[0].damage).toEqual(results[2].damage);
    expect(results[1].lossCount).toBeLessThan(results[0].lossCount);
    console.info('BROKERAGE_OFFLINE_SENSITIVITY', JSON.stringify(results));
  });
  test('total-loss repair remains deterministic with nonzero failure risk at all part tiers', () => {
    for (const parts of [3, 6, 9]) {
      const chance = totalLossRepairChance(parts); let success = 0;
      for (let i = 0; i < 10000; i++) {
        const id = `offline-repair-${i}`, first = deterministicRepairRoll(id, 1);
        expect(deterministicRepairRoll(id, 1)).toBe(first);
        if (first < chance) success++;
      }
      expect(Math.abs(success / 100 - chance)).toBeLessThan(2);
      expect(success).toBeGreaterThan(0); expect(success).toBeLessThan(10000);
    }
  });
});
