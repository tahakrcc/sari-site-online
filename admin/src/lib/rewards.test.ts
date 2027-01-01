import { expect, it } from 'vitest';
import { CHEST_BAND_WEIGHTS, chestRewardBand, legacyChestRewardBand, usesLongChestReveal } from '../../shared/tkChestPolicy';
import { chestEligibleForTier, chestExclusionReason, recommendedChestPools } from '../../shared/tkChestRecommendations';
import { fixedChestOdds, pickWeightedIndex } from '../../shared/tkChests';

const car = (marketValue: number, id = String(marketValue), category = 'automobile') =>
  ({ id, brand: 'Örnek', model: 'A', category, marketValue });

it('şehir sandığında fiyat sınırlarını ve aralık geçişlerini korur', () => {
  const prices = [NaN, 249999, 250000, 400000, 400001, 650000, 650001, 850000, 850001, 1000000, 1000001];
  expect(prices.map(v => chestRewardBand('city', v)))
    .toEqual([null,null,'gray','gray','blue','blue','red','red','yellow','yellow',null]);
});

it('eski makbuzlar için en yakın renk sınırını kullanır', () => {
  expect([1,600000,99999999].map(v => legacyChestRewardBand('city', v))).toEqual(['gray','blue','yellow']);
  expect(usesLongChestReveal('yellow')).toBe(true);
  expect(usesLongChestReveal('red')).toBe(true);
  expect(usesLongChestReveal('blue')).toBe(false);
});

it('uygun olmayan modelin dışlanma sebebini ayırır', () => {
  expect(chestExclusionReason(car(NaN))).toMatch(/değeri/);
  expect(chestExclusionReason(car(500000,'x','classic'))).toMatch(/Klasik/);
  expect(chestExclusionReason(car(100000))).toMatch(/250 bin/);
  expect(chestExclusionReason(car(45000001))).toMatch(/45 milyon/);
  expect(chestExclusionReason(car(45000000))).toBeNull();
});

it('efsane sandığında kategori ile fiyatı birlikte değerlendirir', () => {
  expect(chestEligibleForTier(car(9999999, 'a', 'suv'), 'legend')).toBe(true);
  expect(chestEligibleForTier(car(9999999, 'b', 'marine'), 'legend')).toBe(false);
  expect(chestEligibleForTier(car(3999999), 'legend')).toBe(false);
});

it('dört renk grubundan biri eksikse havuz önermez', () => {
  expect(recommendedChestPools([car(300000),car(500000),car(900000)]).city).toBeNull();
});

it('aynı araç iki kez gelirse tek ödül sayar ve renk bütçesini tam dağıtır', () => {
  const rows = [car(260000), car(310000), car(340000), car(500000), car(760000), car(900000), car(900000)];
  const pool = recommendedChestPools(rows).city!;
  expect(pool).toHaveLength(6);
  expect(pool.reduce((sum, p) => sum + p.weight, 0)).toBe(10000);
  const totals = { gray: 0, blue: 0, red: 0, yellow: 0 };
  for (const item of pool) {
    totals[chestRewardBand('city', Number(item.id))!] += item.weight;
    expect(Number.isInteger(item.weight)).toBe(true);
  }
  expect(totals).toEqual(CHEST_BAND_WEIGHTS);
  expect(recommendedChestPools([...rows].reverse()).city).toEqual(pool);
});

it('üst havuza aktarımda alt gruptaki son aracı korur ve iki havuza aynı kimliği vermez', () => {
  const rows = [300000,510000,550000,620000,750000,760000,910000,950000,1100000,1700000,2300000];
  const { city, garage } = recommendedChestPools(rows.map(v => car(v)));
  expect(city).not.toBeNull();
  expect(garage).not.toBeNull();
  const ids = [...city!, ...garage!].map(e => e.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(garage!.filter(e => Number(e.id) <= 1000000)).toHaveLength(4);
});

it('ağırlıklı seçimde eşik değeri bir sonraki araca aittir', () => {
  expect([0,0.2499,0.25,0.99999].map(roll => pickWeightedIndex([1,3], roll))).toEqual([0,0,1,1]);
  expect(() => pickWeightedIndex([0], 0)).toThrow();
  for (const invalid of [NaN,-1,1]) expect(() => pickWeightedIndex([1], invalid)).toThrow();
});

it('sabit ödül olasılıklarını yüzdeye çevirir ve taşan toplamı reddeder', () => {
  const odds = (...weights: number[]) => fixedChestOdds(weights.map((weight, i) => ({ catalogId: String(i), weight })));
  expect(odds(1,4)?.entries.map(e => e.probability)).toEqual([20,80]);
  expect(odds()).toBeNull();
  expect(odds(1,0)).toBeNull();
  expect(odds(Number.MAX_SAFE_INTEGER,1)).toBeNull();
});
