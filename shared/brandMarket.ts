export const BRAND_MARKET = {
  formulaVersion: 6,
  startingPrice: 1_000,
  maxDailyMove: 0.10,
  maxHourlyMove: 0.015,
  maxAmbientHourlyMove: 0.004,
  maximumVehicleEffect: 0.03,
  spreadRate: 0.003,
  feeRate: 0.0025,
} as const;

export function clampMarketPrice(price: number, previousClose: number) {
  const low = Math.ceil(previousClose * (1 - BRAND_MARKET.maxDailyMove) * 100) / 100;
  const high = Math.floor(previousClose * (1 + BRAND_MARKET.maxDailyMove) * 100) / 100;
  return Math.max(low, Math.min(high, Math.round(price * 100) / 100));
}

export function vehicleMarketFactor(price: number, startingPrice: number = BRAND_MARKET.startingPrice) {
  const relativeChange = (price - startingPrice) / startingPrice;
  return 1 + Math.max(-BRAND_MARKET.maximumVehicleEffect,
    Math.min(BRAND_MARKET.maximumVehicleEffect, relativeChange * 0.2));
}

export function tradeQuote(price: number, side: 'buy' | 'sell', quantity: number) {
  const unitPrice = Math.max(1, Math.round(price * (side === 'buy' ? 1 + BRAND_MARKET.spreadRate : 1 - BRAND_MARKET.spreadRate)));
  const gross = unitPrice * quantity;
  const fee = Math.max(1, Math.ceil(gross * BRAND_MARKET.feeRate));
  return { unitPrice, gross, fee, net: side === 'buy' ? gross + fee : gross - fee };
}

// Numerical safety only; there is no gameplay order or position ceiling.
export function isSafeTradeQuote(quote: ReturnType<typeof tradeQuote>) {
  return Object.values(quote).every(value => Number.isSafeInteger(value) && value >= 0);
}
