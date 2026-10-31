export const CHEST_TIERS = ['city', 'garage', 'prestige'] as const;
export type ChestTier = (typeof CHEST_TIERS)[number];

export const CHEST_DEFAULTS: Record<ChestTier, { name: string; price: number }> = {
  city: { name: 'Şehir Sandığı', price: 50 },
  garage: { name: 'Garaj Sandığı', price: 125 },
  prestige: { name: 'Prestij Sandığı', price: 250 },
};

export function pickWeightedIndex(weights: readonly number[], roll: number): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || !Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error('Sandık olasılıkları geçersiz.');
  let cursor = Math.floor(roll * total);
  for (let index = 0; index < weights.length; index += 1) {
    cursor -= weights[index];
    if (cursor < 0) return index;
  }
  throw new Error('Sandık sonucu seçilemedi.');
}
