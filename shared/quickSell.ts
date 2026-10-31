export const QUICK_SELL_RATE = 0.45;

export function quickSellPrice(marketValue: number, acquisitionPrice?: number): number {
  if (!Number.isSafeInteger(marketValue) || marketValue <= 0) return 0;
  const marketOffer = Math.floor(marketValue * QUICK_SELL_RATE);
  if (!Number.isSafeInteger(acquisitionPrice) || !acquisitionPrice || acquisitionPrice <= 0) return marketOffer;
  return Math.min(marketOffer, Math.floor(acquisitionPrice * 0.95));
}
