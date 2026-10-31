export type SellerBand = { firstCounterPercent: number; floorPercent: number; maxLossPercent: number };

export const DEFAULT_SELLER_BANDS: SellerBand[] = [
  { firstCounterPercent: 90, floorPercent: 85, maxLossPercent: 15 },
  { firstCounterPercent: 93, floorPercent: 88, maxLossPercent: 12 },
  { firstCounterPercent: 95, floorPercent: 90, maxLossPercent: 10 },
  { firstCounterPercent: 97, floorPercent: 92, maxLossPercent: 8 },
];

export function sellerBandIndex(askingPrice: number): number {
  return askingPrice <= 1_000_000 ? 0 : askingPrice <= 3_000_000 ? 1 : askingPrice <= 5_000_000 ? 2 : 3;
}

export function sellerPriceLimits(askingPrice: number, marketValue: number, acquisitionPrice: number,
  bands: SellerBand[] = DEFAULT_SELLER_BANDS) {
  const band = bands[sellerBandIndex(askingPrice)];
  const floor = Math.max(
    Math.ceil(askingPrice * band.floorPercent / 100),
    Math.ceil(marketValue * band.floorPercent / 100),
    acquisitionPrice > 0 ? Math.ceil(acquisitionPrice * (100 - band.maxLossPercent) / 100) : 0,
  );
  const firstCounter = Math.max(floor, Math.ceil(askingPrice * band.firstCounterPercent / 100));
  return { floor, firstCounter: Math.min(askingPrice, firstCounter), band: sellerBandIndex(askingPrice) };
}

export function sellerReplyDelayMs(id: string, minimumSeconds: number, maximumSeconds: number) {
  let hash = 2166136261;
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return (minimumSeconds + hash % (maximumSeconds - minimumSeconds + 1)) * 1000;
}
