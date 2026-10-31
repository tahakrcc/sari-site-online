const MINUTE = 60_000;
const MAX_LIVE_AGE = 10 * MINUTE;

export type BrandMarketWindow = '1h' | '1d' | '3d';

const BRAND_MARKET_WINDOWS: Record<BrandMarketWindow, { durationMs: number; readLimit: number; label: string }> = {
  '1h': { durationMs: 60 * MINUTE, readLimit: 20, label: '1 SAAT' },
  '1d': { durationMs: 24 * 60 * MINUTE, readLimit: 300, label: '1 GÜN' },
  '3d': { durationMs: 3 * 24 * 60 * MINUTE, readLimit: 900, label: '3 GÜN' },
};

export function brandMarketWindowConfig(window: BrandMarketWindow) {
  return BRAND_MARKET_WINDOWS[window];
}

export function sampleBrandMarketCandles<T>(candles: T[], maxPoints = 49): T[] {
  if (candles.length <= maxPoints) return candles;
  if (maxPoints <= 1) return [candles[candles.length - 1]];
  const sampled: T[] = [];
  for (let index = 0; index < maxPoints; index += 1) {
    const sourceIndex = Math.round(index * (candles.length - 1) / (maxPoints - 1));
    sampled.push(candles[sourceIndex]);
  }
  return sampled;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function stableUnit(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 0xffff_ffff;
}

/**
 * Sunucu kotasyonları arasındaki dakikalarda yalnızca ekranda gösterilen küçük
 * bir piyasa hareketi üretir. İşlem, portföy ve alarm değerleri bu kotasyonu
 * kullanmaz. Veri eskimişse hareket tamamen durur.
 */
export function minuteMarketDisplayQuote(args: {
  brand: string;
  price: number;
  previousClose: number;
  updatedAt: number;
  now: number;
}) {
  const baseChange = (args.price - args.previousClose) / args.previousClose * 100;
  const age = Math.max(0, args.now - args.updatedAt);
  const minutesSinceUpdate = Math.floor(age / MINUTE);
  if (age > MAX_LIVE_AGE || minutesSinceUpdate < 1) {
    return { price: args.price, changePercent: baseChange, visual: false };
  }

  const minuteBucket = Math.floor(args.now / MINUTE);
  const direction = stableUnit(`${args.brand}:${minuteBucket}:direction`) >= 0.5 ? 1 : -1;
  const magnitude = 0.0004 + stableUnit(`${args.brand}:${minuteBucket}:magnitude`) * 0.0012;
  const low = args.previousClose * 0.90;
  const high = args.previousClose * 1.10;
  const price = Math.round(clamp(args.price * (1 + direction * magnitude), low, high) * 100) / 100;
  return {
    price,
    changePercent: (price - args.previousClose) / args.previousClose * 100,
    visual: true,
  };
}
