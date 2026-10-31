import type { ChestTier } from './tkChests';

export type ChestCandidate = {
  id: string;
  brand: string;
  model: string;
  category: string;
  marketValue: number;
};

// Klasikler ve çok pahalı modeller sandıkların dışında kalır.
const CITY_LIMIT = 1_500_000;
const GARAGE_LIMIT = 3_500_000;
export const EXCLUSIVE_CHEST_VALUE = 20_000_000;
export const MAX_RECOMMENDED_CHEST_ENTRIES = 50;

export function chestExclusionReason(candidate: Pick<ChestCandidate, 'category' | 'marketValue'>): string | null {
  if (!Number.isFinite(candidate.marketValue) || candidate.marketValue <= 0) return 'Geçerli katalog değeri yok.';
  if (candidate.category === 'classic') return 'Klasik araçlar sandık dışındadır.';
  if (candidate.marketValue >= EXCLUSIVE_CHEST_VALUE) return '20 milyon ₺ ve üzerindeki özel araçlar sandık dışındadır.';
  return null;
}

export function chestTierForCandidate(candidate: Pick<ChestCandidate, 'category' | 'marketValue'>): ChestTier | null {
  if (chestExclusionReason(candidate)) return null;
  if (candidate.marketValue < CITY_LIMIT) return 'city';
  if (candidate.marketValue < GARAGE_LIMIT) return 'garage';
  return 'prestige';
}

function weightedEntries(rows: ChestCandidate[]): Array<{ id: string; weight: number }> {
  const ordered = [...rows].sort((a, b) => a.marketValue - b.marketValue || a.id.localeCompare(b.id));
  const budget = 10_000 - ordered.length;
  const scores = ordered.map(row => 1 / row.marketValue);
  const scoreTotal = scores.reduce((total, score) => total + score, 0);
  const fractions = scores.map((score, index) => ({ index, exact: score / scoreTotal * budget }));
  const result = ordered.map((row, index) => ({ id: row.id, weight: 1 + Math.floor(fractions[index].exact) }));
  const remaining = 10_000 - result.reduce((total, row) => total + row.weight, 0);
  fractions.sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.index - b.index);
  for (let index = 0; index < remaining; index += 1) result[fractions[index].index].weight += 1;
  return result;
}

export function recommendedChestPools(candidates: ChestCandidate[]): Record<ChestTier, Array<{ id: string; weight: number }> | null> {
  const tiers: ChestTier[] = ['city', 'garage', 'prestige'];
  const used = new Set<string>();
  return Object.fromEntries(tiers.map(tier => {
    const rows = candidates.filter(row => {
      if (chestTierForCandidate(row) !== tier || used.has(row.id)) return false;
      used.add(row.id);
      return true;
    });
    return [tier, rows.length > 0 && rows.length <= MAX_RECOMMENDED_CHEST_ENTRIES ? weightedEntries(rows) : null];
  })) as Record<ChestTier, Array<{ id: string; weight: number }> | null>;
}
