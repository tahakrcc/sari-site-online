export const GLOBAL_MARKET_ACTIVITY_KEY = '__all_brands__';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export type BrandActivityPoint = {
  bucketAt: number;
  weightedSales: number;
  grossSales: number;
  priceRatioWeight: number;
  weightedPriceRatioTotal: number;
  listingDurationWeight: number;
  weightedListingDurationHours: number;
};

export type MarketSignal = {
  signal: number;
  confidence: number;
  pricePressure: number;
  velocity: number;
  turnover: number;
  saleSpeed: number;
  sales24h: number;
  vehicleVolume24h: number;
};

const clamp = (value: number, low = -1, high = 1) => Math.max(low, Math.min(high, value));

function summarize(points: BrandActivityPoint[], now: number) {
  const recentStart = now - DAY;
  const historyStart = now - 7 * DAY;
  const recent = points.filter(point => point.bucketAt >= recentStart);
  const baseline = points.filter(point => point.bucketAt >= historyStart && point.bucketAt < recentStart);
  const sum = (rows: BrandActivityPoint[], field: keyof BrandActivityPoint) => rows.reduce((total, row) => total + row[field], 0);
  const recentSales = sum(recent, 'weightedSales');
  const baselineSalesPerDay = sum(baseline, 'weightedSales') / 6;
  const ratioWeight = sum(recent, 'priceRatioWeight');
  const durationWeight = sum(recent, 'listingDurationWeight');
  return {
    recentSales,
    totalSales: sum(points, 'weightedSales'),
    baselineSalesPerDay,
    averagePriceRatio: ratioWeight > 0 ? sum(recent, 'weightedPriceRatioTotal') / ratioWeight : null,
    averageDurationHours: durationWeight > 0 ? sum(recent, 'weightedListingDurationHours') / durationWeight : null,
    vehicleVolume24h: sum(recent, 'grossSales'),
  };
}

function weightedComponents(components: Array<{ value: number; weight: number; enabled: boolean }>) {
  const enabled = components.filter(component => component.enabled);
  const weight = enabled.reduce((total, component) => total + component.weight, 0);
  return weight > 0 ? enabled.reduce((total, component) => total + component.value * component.weight, 0) / weight : 0;
}

/**
 * Oyundaki gerçekleşmiş araç satışlarından deterministik marka sinyali üretir.
 * Veri azsa marka, genel araç piyasasına yaklaşır; veri yoksa sahte oynaklık üretmez.
 */
export function calculateVehicleMarketSignal(args: {
  brandPoints: BrandActivityPoint[];
  globalPoints: BrandActivityPoint[];
  brandActiveListings: number;
  globalActiveListings: number;
  now: number;
}): MarketSignal {
  const brand = summarize(args.brandPoints, args.now);
  const global = summarize(args.globalPoints, args.now);
  const pricePressure = brand.averagePriceRatio === null ? 0 : clamp((brand.averagePriceRatio - 1) / 0.12);
  const velocity = clamp((brand.recentSales - brand.baselineSalesPerDay) / Math.max(1, brand.baselineSalesPerDay));
  const brandTurnover = brand.recentSales / Math.max(1, args.brandActiveListings + brand.recentSales);
  const globalTurnover = global.recentSales / Math.max(1, args.globalActiveListings + global.recentSales);
  const turnover = global.recentSales > 0 ? clamp((brandTurnover - globalTurnover) / 0.15) : 0;
  const saleSpeed = brand.averageDurationHours !== null && global.averageDurationHours !== null
    ? clamp((global.averageDurationHours - brand.averageDurationHours) / Math.max(24, global.averageDurationHours))
    : 0;
  const brandSpecific = weightedComponents([
    { value: pricePressure, weight: 0.45, enabled: brand.averagePriceRatio !== null },
    { value: velocity, weight: 0.25, enabled: brand.totalSales > 0 },
    { value: turnover, weight: 0.20, enabled: brand.totalSales > 0 && global.totalSales > 0 },
    { value: saleSpeed, weight: 0.10, enabled: brand.averageDurationHours !== null && global.averageDurationHours !== null },
  ]);
  const globalPricePressure = global.averagePriceRatio === null ? 0 : clamp((global.averagePriceRatio - 1) / 0.12);
  const globalVelocity = clamp((global.recentSales - global.baselineSalesPerDay) / Math.max(1, global.baselineSalesPerDay));
  const globalSignal = weightedComponents([
    { value: globalPricePressure, weight: 0.6, enabled: global.averagePriceRatio !== null },
    { value: globalVelocity, weight: 0.4, enabled: global.totalSales > 0 },
  ]);
  const confidence = clamp(brand.totalSales / 8, 0, 1);
  const confidenceAdjustedBrand = confidence * brandSpecific + (1 - confidence) * globalSignal;
  return {
    signal: clamp(0.75 * confidenceAdjustedBrand + 0.25 * globalSignal),
    confidence,
    pricePressure,
    velocity,
    turnover,
    saleSpeed,
    sales24h: brand.recentSales,
    vehicleVolume24h: brand.vehicleVolume24h,
  };
}

export function dominantMarketReason(signal: MarketSignal) {
  const candidates = [
    { key: 'price' as const, value: signal.pricePressure },
    { key: 'velocity' as const, value: signal.velocity },
    { key: 'turnover' as const, value: signal.turnover },
    { key: 'speed' as const, value: signal.saleSpeed },
  ];
  return candidates.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
}
