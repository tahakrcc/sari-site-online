export const CHEST_TIERS = ['city', 'garage', 'prestige', 'legend'] as const;
export type ChestTier = (typeof CHEST_TIERS)[number];

export const CHEST_DEFAULTS: Record<ChestTier, { name: string; price: number }> = {
  city: { name: 'Şehir Sandığı', price: 50 },
  garage: { name: 'Garaj Sandığı', price: 125 },
  prestige: { name: 'Prestij Sandığı', price: 250 },
  legend: { name: 'Efsane Sandığı', price: 600 },
};

export function pickWeightedIndex(weights: readonly number[], roll: number): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || !Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error('Sandık olasılıkları geçersiz.');
  let cursor = roll * total;
  for (let index = 0; index < weights.length; index += 1) {
    cursor -= weights[index];
    if (cursor < 0) return index;
  }
  throw new Error('Sandık sonucu seçilemedi.');
}

// Older catalogs and inventory snapshots use fixed weights, without player guarantees.
export function fixedChestOdds<T extends string>(entries: ReadonlyArray<{ catalogId: T; weight: number }>) {
  if (!entries.length || entries.some(entry => !Number.isSafeInteger(entry.weight) || entry.weight < 1)) return null;
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isSafeInteger(total)) return null;
  return {
    entries: entries.map(entry => ({ catalogId: entry.catalogId, probability: entry.weight * 100 / total })),
    cashMin: 0, cashMax: 0, promotionChance: 0,
  };
}
