import { expect, test } from 'vitest';
import { candidatePricing } from './lib/brokeragePricing';
import { advanceDialogueNegotiation, PERSONALITY_APPROACH, requiredOffer } from './lib/brokerageNegotiation';
import { marketEstimate } from './lib/brokerageSkills';
import { brokerageInspectionFee } from './lib/brokerageInspection';
import { marketFee } from './lib/trade';
import { deterministicRepairRoll, totalLossRepairChance } from './lib/vehicleDamage';
import { systemBuyoutPrice } from '../shared/systemBuyout';
import { SCRAP_ECONOMY } from '../shared/economyConfig';

// Runs the SAME pricing, negotiation, fee, appraisal and repair functions used
// by real mutations. Authoritative admin reference values remain an input, not
// a newly invented valuation algorithm. Separate mutation tests prove wiring.
// Stress assumptions (not live predictions): resale ±8% around reference;
// repair costs 0/4/10/25/50% for the five approved 55/20/10/10/5 risk cohorts.
function simulate(pool: 'normal' | 'special', level: number, seedValue: number) {
  let seed = seedValue;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const personalities = Object.keys(PERSONALITY_APPROACH) as (keyof typeof PERSONALITY_APPROACH)[];
  const checked: number[] = [], blind: number[] = [], damage = [0, 0, 0, 0, 0];
  let checkedTotalNet = 0, inspectionSpend = 0, rejected = 0;
  for (let i = 0; i < 10000; i++) {
    const sessionId = `scenario-${i}`, min = pool === 'normal' ? 250000 : 500000, max = pool === 'normal' ? 1500000 : 5000000;
    const reference = Math.round(min + random() * (max - min));
    const pricing = { version: 'checked_margin_v1' as const, askPositionBps: Math.floor(random() * 10001), floorPositionBps: Math.floor(random() * 10001) };
    const { askingPrice, floorPrice } = candidatePricing(reference, pricing);
    const roll = random(), kind = roll < .55 ? 0 : roll < .75 ? 1 : roll < .85 ? 2 : roll < .95 ? 3 : 4; damage[kind]++;
    const repairCost = Math.round(reference * [0, .04, .10, .25, .50][kind]);
    const resale = Math.round(reference * (.92 + random() * .16));
    const personality = personalities[i % personalities.length];
    let n = { trust: 50, patience: 70, concession: 0, tactics: [] as string[] };
    for (const [turn, approach] of ['direct', 'evidence', 'patient'].entries()) n = advanceDialogueNegotiation(n, {
      sessionId, turn, approach, persuasion: level, personality, verifiedEvidence: turn === 1,
    });
    const price = requiredOffer(askingPrice, floorPrice, level, n.concession, n.trust, personality);
    expect(price).toBeGreaterThanOrEqual(floorPrice); expect(price).toBeLessThanOrEqual(askingPrice);
    expect(n.patience).toBeGreaterThan(28); // Enough for rejected offer + firm-counter acceptance.
    const fee = brokerageInspectionFee('comprehensive', askingPrice); inspectionSpend += fee;
    const estimate = marketEstimate(sessionId, askingPrice, level), publicCenter = Math.round((estimate.lower + estimate.upper) / 2);
    // Only public information: complete inspection's repair/total-loss result,
    // displayed appraisal midpoint and seller counter. No hidden floor/reference
    // is used by the buy/decline policy. All declined inspection fees still count.
    if (kind !== 4 && price + fee + repairCost <= publicCenter) {
      const net = resale - marketFee(resale) - price - fee - repairCost;
      checked.push(net / reference * 100); checkedTotalNet += net;
    } else { rejected++; checkedTotalNet -= fee; }
    // Rushed purchase: accepts asking without report. Total loss uses the actual
    // deterministic repair chance; failure pays diagnostic fee and 10% salvage.
    const failed = kind === 4 && deterministicRepairRoll(`stress-${i}`, 1) >= totalLossRepairChance(9);
    const blindNet = failed ? Math.floor(reference * SCRAP_ECONOMY.partsOnlyRate) - askingPrice - Math.max(1, Math.round(repairCost * .1))
      : resale - marketFee(resale) - askingPrice - repairCost;
    blind.push(blindNet / reference * 100);
    expect(systemBuyoutPrice(reference, { overallPercent: 90, damageClass: 'none' }, price)).toBeLessThan(price);
  }
  checked.sort((a, b) => a - b); blind.sort((a, b) => a - b);
  return { pool, level, seed: seedValue, damage, inspected: 10000, bought: checked.length, rejected, inspectionSpend,
    checkedWinPercent: checked.filter(n => n > 0).length / checked.length * 100,
    checkedMedianPercent: checked[Math.floor(checked.length / 2)], checkedMinPercent: checked[0],
    checkedTotalNet, blindLossPercent: blind.filter(n => n < 0).length / 100, blindMedianPercent: blind[5000] };
}

test('calibrated public-information strategy usually earns small profit, never a guarantee', () => {
  const rows = [42, 20261021, 98173].flatMap(seed => (['normal', 'special'] as const).flatMap(pool => [1, 10].map(level => simulate(pool, level, seed))));
  for (const r of rows) {
    expect(r.checkedWinPercent).toBeGreaterThan(65); expect(r.checkedWinPercent).toBeLessThan(100);
    expect(r.checkedMedianPercent).toBeGreaterThan(0); expect(r.checkedMedianPercent).toBeLessThan(12);
    expect(r.checkedTotalNet).toBeGreaterThan(0); expect(r.checkedMinPercent).toBeLessThan(0);
    expect(r.blindLossPercent).toBeGreaterThan(70); expect(r.blindLossPercent).toBeLessThan(100);
    expect(r.damage[4]).toBeGreaterThan(400); expect(r.damage[4]).toBeLessThan(600);
  }
  if (process.env.PRINT_BROKERAGE_CALIBRATION === '1') process.stdout.write(`BROKERAGE_CALIBRATION ${JSON.stringify(rows)}\n`);
});
