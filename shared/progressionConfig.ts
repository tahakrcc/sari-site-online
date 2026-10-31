export const EARLY_LEVEL_THRESHOLDS = [0, 120, 280, 400, 560, 800, 1_100, 1_500, 2_050, 2_700] as const;

export const LATE_LEVEL_BASE_XP = 600;
export const LATE_LEVEL_XP_SLOPE = 55;

export const XP_REWARDS = {
  purchase: 180,
  sale: 280,
  first_sale: 150,
  inspection: 40,
  sales_milestone: 500,
  achievement: 200,
} as const;

export const FIRST_TRADE_ACHIEVEMENT_XP = 100;

export const MAX_MARKET_VALUE_XP_BONUS = 100;

// İlan fiyatı oyuncu tarafından değiştirilebilir; XP yalnızca aracın sunucudaki
// piyasa değerinden hesaplanır. Basamaklı ve tavanlı yapı pahalı araçları anlamlı
// kılar, ancak tek bir lüks aracın çok sayıda seviye atlatmasını engeller.
export function marketValueXpBonus(marketValue: number): number {
  if (!Number.isFinite(marketValue) || marketValue < 750_000) return 0;
  if (marketValue < 1_500_000) return 25;
  if (marketValue < 3_000_000) return 50;
  if (marketValue < 6_000_000) return 75;
  return MAX_MARKET_VALUE_XP_BONUS;
}
