import { CATALOG_SEED } from './catalogSeed';

const FALLBACK_STARTING_PRICE = 1_000;
const MIN_STARTING_PRICE = 350;
const MAX_STARTING_PRICE = 7_500;
const REFERENCE_VEHICLE_VALUE = 300_000;

const vehicleValuesByBrand = new Map<string, number[]>();
for (const model of CATALOG_SEED) {
  const values = vehicleValuesByBrand.get(model.brand) ?? [];
  values.push(model.baseMarketValue);
  vehicleValuesByBrand.set(model.brand, values);
}

// Marka endeksini katalogdaki ortalama araç değerinden üretir. Logaritmik ölçek,
// ekonomik ve lüks markaları ayırırken en pahalı markaların tabloyu ezmesini önler.
export function brandStartingPrice(brand: string) {
  const values = vehicleValuesByBrand.get(brand);
  if (!values?.length) return FALLBACK_STARTING_PRICE;
  const averageVehicleValue = values.reduce((sum, value) => sum + value, 0) / values.length;
  const rawPrice = 500 + 1_000 * Math.log(averageVehicleValue / REFERENCE_VEHICLE_VALUE);
  return Math.round(Math.max(MIN_STARTING_PRICE, Math.min(MAX_STARTING_PRICE, rawPrice)) / 10) * 10;
}
