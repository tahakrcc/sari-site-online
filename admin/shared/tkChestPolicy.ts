import type { ChestTier } from './tkChests';

export const CHEST_REWARD_BANDS = ['gray', 'blue', 'red', 'yellow'] as const;
export type ChestRewardBand = (typeof CHEST_REWARD_BANDS)[number];

// Approved model market-value bands, in Turkish lira. The upper bound is inclusive.
export const CHEST_VALUE_BANDS: Record<ChestTier, { min: number; gray: number; blue: number; red: number; yellow: number }> = {
  city: { min: 250_000, gray: 400_000, blue: 650_000, red: 850_000, yellow: 1_000_000 },
  garage: { min: 500_000, gray: 1_000_000, blue: 1_600_000, red: 2_100_000, yellow: 2_500_000 },
  prestige: { min: 1_250_000, gray: 2_500_000, blue: 5_000_000, red: 7_500_000, yellow: 10_000_000 },
  legend: { min: 4_000_000, gray: 12_000_000, blue: 22_000_000, red: 35_000_000, yellow: 45_000_000 },
};

// Total chance per colour, not per vehicle; all four totals add up to 10,000.
export const CHEST_BAND_WEIGHTS: Record<ChestRewardBand, number> = {
  gray: 5_500, blue: 3_000, red: 1_200, yellow: 300,
};

export const CHEST_BAND_LABELS: Record<ChestRewardBand, string> = {
  gray: 'GRİ', blue: 'MAVİ', red: 'KIRMIZI', yellow: 'SARI',
};

export const CHEST_BAND_COLORS: Record<ChestRewardBand, string> = {
  gray: '#A7B0B9', blue: '#4CA6E8', red: '#EC6468', yellow: '#F4C65C',
};

export function chestRewardBand(tier: ChestTier, marketValue: number): ChestRewardBand | null {
  if (!Number.isFinite(marketValue)) return null;
  const bounds = CHEST_VALUE_BANDS[tier];
  if (marketValue < bounds.min || marketValue > bounds.yellow) return null;
  if (marketValue <= bounds.gray) return 'gray';
  if (marketValue <= bounds.blue) return 'blue';
  if (marketValue <= bounds.red) return 'red';
  return 'yellow';
}

// Older receipts predate rewardBand and may fall outside today's price bands.
// Keep their reveal at the nearest edge instead of mislabeling an expensive car gray.
export function legacyChestRewardBand(tier: ChestTier, marketValue: number): ChestRewardBand {
  const current = chestRewardBand(tier, marketValue);
  if (current) return current;
  return marketValue > CHEST_VALUE_BANDS[tier].yellow ? 'yellow' : 'gray';
}

export function usesLongChestReveal(band: ChestRewardBand): boolean {
  return band === 'red' || band === 'yellow';
}
