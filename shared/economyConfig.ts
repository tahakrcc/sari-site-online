export const STARTING_BALANCE = 1_000_000;
export { BRAND_MARKET_MIN_LEVEL, GARAGE_CONTEST_VOTE_MIN_LEVEL, GARAGE_CONTEST_JOIN_MIN_LEVEL, GALLERY_CREATION_MIN_LEVEL, GALLERY_CREATION_MIN_SALES } from './featureUnlocks';
export const GALLERY_CREATION_COST = 5_000_000;

export const DAILY_REWARD_CASH = [15_000, 20_000, 25_000, 35_000, 45_000, 60_000, 100_000] as const;
export const DAILY_REWARD_XP = [10, 15, 20, 25, 30, 40, 60] as const;

export const GALLERY_WEEKLY_UPKEEP = {
  1: 10_000,
  2: 25_000,
  3: 50_000,
} as const;

export const WEEKLY_MISSION_CASH_BUDGET = {
  starter: 200_000,
  developing: 350_000,
  experienced: 550_000,
  expert: 800_000,
} as const;

export const WEEKLY_MISSION_XP_BUDGET = {
  starter: 200,
  developing: 350,
  experienced: 500,
  expert: 700,
} as const;

export const LISTING_FEE_CONFIG = {
  freeQuota: 3,
  rateStep: 0.0075,
  maxRate: 0.08,
  minFee: 2_500,
  maxFee: 100_000,
} as const;

export const SCRAP_ECONOMY = {
  quickSaleRate: 0.30,
  offerMinRate: 0.20,
  offerMaxRate: 0.40,
  resaleMarkupRate: 0.30,
  // Güvenli tamiri başarısız pert araç için parça bedeli.
  // 1.000.000 ₺ piyasa değerinde yaklaşık 100.000 ₺ verir.
  partsOnlyRate: 0.10,
} as const;

export const TRADE_ECONOMY = {
  feeRate: 0.01,
  offerTtlMs: 24 * 60 * 60 * 1000,
} as const;
