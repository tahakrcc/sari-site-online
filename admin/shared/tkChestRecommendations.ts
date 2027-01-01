import { CHEST_TIERS, type ChestTier } from './tkChests';
import { CHEST_BAND_WEIGHTS, CHEST_REWARD_BANDS, CHEST_VALUE_BANDS, chestRewardBand } from './tkChestPolicy';

export type ChestCandidate = {
  id: string;
  brand: string;
  model: string;
  category: string;
  marketValue: number;
};

// Klasikler ve çok pahalı modeller sandıkların dışında kalır.
export const EXCLUSIVE_CHEST_VALUE = 45_000_000;
export const MAX_RECOMMENDED_CHEST_ENTRIES = 50;

export function chestExclusionReason(candidate: Pick<ChestCandidate, 'category' | 'marketValue'>): string | null {
  if (!Number.isFinite(candidate.marketValue) || candidate.marketValue <= 0) return 'Geçerli katalog değeri yok.';
  if (candidate.category === 'classic') return 'Klasik araçlar sandık dışındadır.';
  if (candidate.marketValue < CHEST_VALUE_BANDS.city.min) return '250 bin ₺ altındaki araçlar sandık dışındadır.';
  if (candidate.marketValue > EXCLUSIVE_CHEST_VALUE) return '45 milyon ₺ üzerindeki özel araçlar sandık dışındadır.';
  return null;
}

export function chestTierForCandidate(candidate: Pick<ChestCandidate, 'category' | 'marketValue'>): ChestTier | null {
  if (chestExclusionReason(candidate)) return null;
  return CHEST_TIERS.find(tier => chestRewardBand(tier, candidate.marketValue)) ?? null;
}

export function chestEligibleForTier(candidate: Pick<ChestCandidate, 'category' | 'marketValue'>, tier: ChestTier): boolean {
  return !chestExclusionReason(candidate) && !!chestRewardBand(tier, candidate.marketValue)
    && (tier !== 'legend' || candidate.category === 'automobile' || candidate.category === 'suv');
}

export function recommendedChestPools(candidates: ChestCandidate[]): Record<ChestTier, Array<{ id: string; weight: number }> | null> {
  const pools = Object.fromEntries(CHEST_TIERS.map(tier => [tier, [] as ChestCandidate[]])) as Record<ChestTier, ChestCandidate[]>;
  const seen = new Set<string>();
  for (const row of [...candidates].sort((a, b) => a.marketValue - b.marketValue || a.id.localeCompare(b.id))) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const preferred = chestTierForCandidate(row);
    if (preferred && chestEligibleForTier(row, preferred)) pools[preferred].push(row);
  }
  // Put a few genuinely lower-value cars in each higher-priced chest while
  // keeping every vehicle in one pool and every donor colour represented.
  for (const tier of CHEST_TIERS.slice(1)) {
    for (const band of CHEST_REWARD_BANDS) {
      const targetCount = band === 'gray' ? 4 : 1;
      while (pools[tier].filter(row => chestRewardBand(tier, row.marketValue) === band).length < targetCount) {
        const donor = CHEST_TIERS.flatMap(other => other === tier ? [] : pools[other].map(row => ({ other, row })))
          .filter(({ other, row }) => chestEligibleForTier(row, tier)
            && chestRewardBand(tier, row.marketValue) === band
            && pools[other].filter(item => chestRewardBand(other, item.marketValue)
              === chestRewardBand(other, row.marketValue)).length > 1)
          .sort((a, b) => a.row.marketValue - b.row.marketValue || a.row.id.localeCompare(b.row.id))[0];
        if (!donor) break;
        pools[donor.other] = pools[donor.other].filter(row => row.id !== donor.row.id);
        pools[tier].push(donor.row);
      }
    }
  }
  return Object.fromEntries(CHEST_TIERS.map(tier => {
    const rows = pools[tier];
    const complete = CHEST_REWARD_BANDS.every(band => rows.some(row => chestRewardBand(tier, row.marketValue) === band));
    return [tier, complete && rows.length <= MAX_RECOMMENDED_CHEST_ENTRIES ? weightedEntriesForTier(tier, rows) : null];
  })) as Record<ChestTier, Array<{ id: string; weight: number }> | null>;
}

function weightedEntriesForTier(tier: ChestTier, rows: ChestCandidate[]) {
  return CHEST_REWARD_BANDS.flatMap(band => {
    const ordered = rows.filter(row => chestRewardBand(tier, row.marketValue) === band)
      .sort((a, b) => a.marketValue - b.marketValue || a.id.localeCompare(b.id));
    const budget = CHEST_BAND_WEIGHTS[band] - ordered.length;
    const scores = ordered.map(row => 1 / row.marketValue);
    const total = scores.reduce((sum, score) => sum + score, 0);
    const fractions = scores.map((score, index) => ({ index, exact: score / total * budget }));
    const weighted = ordered.map((row, index) => ({ id: row.id, weight: 1 + Math.floor(fractions[index].exact) }));
    const remainder = CHEST_BAND_WEIGHTS[band] - weighted.reduce((sum, row) => sum + row.weight, 0);
    fractions.sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.index - b.index);
    for (let index = 0; index < remainder; index += 1) weighted[fractions[index].index].weight += 1;
    return weighted;
  });
}
