export const STARTING_BALANCE = 1_000_000;
export const GALLERY_CREATION_COST = 500_000;

export const DAILY_REWARD_CASH = [20_000, 25_000, 30_000, 35_000, 45_000, 60_000, 85_000] as const;

export const GALLERY_WEEKLY_UPKEEP = {
  1: 10_000,
  2: 25_000,
  3: 50_000,
} as const;

export const WEEKLY_MISSION_CASH_BUDGET = {
  starter: 150_000,
  developing: 250_000,
  experienced: 425_000,
  expert: 650_000,
} as const;

export const LISTING_FEE_CONFIG = {
  freeQuota: 3,
  rateStep: 0.0075,
  maxRate: 0.08,
  minFee: 2_500,
  maxFee: 100_000,
} as const;
