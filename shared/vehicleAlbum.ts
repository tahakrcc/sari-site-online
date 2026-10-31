import { vehicleCatalog } from '../data/catalog';

export const VEHICLE_ALBUM_VOLUME = 'road-v1' as const;
// Existing catalog additions remain in the first book without rewriting their saved photos.
export const VEHICLE_ALBUM_EXPANSION_VOLUME = 'road-expansion' as const;
export const VEHICLE_ALBUM_SECOND_VOLUME = 'road-v2' as const;
export const VEHICLE_ALBUM_FRAME = 'album-collector' as const;
export const VEHICLE_ALBUM_BADGE = 'album-road-v1' as const;
export type AlbumPriceVolume = 1 | 2 | 3;
export function albumPriceVolume(baseMarketValue: number): AlbumPriceVolume {
  if (baseMarketValue < 2_000_000) return 1;
  if (baseMarketValue < 10_000_000) return 2;
  return 3;
}

// Frozen first-volume membership and page order. Later catalog additions cannot
// change an already earned percentage or the final reward threshold.
export const ROAD_VOLUME_MODEL_KEYS = [
  'aurin-a4', 'aurin-q5', 'aurin-rs7', 'bmv-320i', 'bmv-520i', 'bmv-m4',
  'mersoo-a', 'mersoo-e', 'mersoo-g63', 'mersoo-sl63', 'mersoo-s680',
  'volksberg-golv', 'volksberg-tigan', 'volksberg-passot', 'renoo-klio', 'renoo-megan',
  'forde-fiesto', 'forde-fokus', 'forde-mustan-69', 'opal-korsa', 'opal-astro',
  'toyoda-korolo', 'toyoda-hilox', 'hyundo-i20', 'hyundo-aksen', 'hyundo-tukson',
  'pejo-3008', 'pejo-206', 'pejo-301', 'honva-civik', 'honva-crb',
  'fiot-egeo', 'fiot-pando', 'sitron-c3', 'skodo-oktavo', 'volvi-s60', 'volvi-xc60',
  'minor-coopor', 'minor-coopor-s', 'dacyo-dustor', 'nisson-kaskay', 'kya-sportag',
  'mitsuba-l200', 'jipp-wranglor', 'masero-gibli', 'landrovor-defendor',
  'rangerovor-sport', 'ferroni-458', 'ferroni-f8', 'lamborni-huraco',
  'lamborni-aventor', 'bugarti-charon', 'tovas-sahin', 'chevron-impalo-67',
  'dodgo-charjer-70', 'tesva-modul-3', 'tesva-modul-y', 'tugg-t10s', 'tugg-t10f',
] as const;

const catalogByKey = new Map(vehicleCatalog.flatMap(brand => brand.models.map(model => [model.model3d, {
  key: model.model3d, brand: brand.name, model: model.name, category: model.category, baseMarketValue: model.baseMarketValue,
}] as const)));
export const VEHICLE_ALBUM_MODELS = ROAD_VOLUME_MODEL_KEYS.map(key => {
  const model = catalogByKey.get(key);
  if (!model) throw new Error(`Album volume road-v1 model missing from catalog: ${key}`);
  return model;
});

const byKey = new Map(VEHICLE_ALBUM_MODELS.map((model) => [model.key, model]));
export const ROAD_VOLUME_MODEL_KEY_SET: ReadonlySet<string> = new Set(ROAD_VOLUME_MODEL_KEYS);
const byName = new Map(VEHICLE_ALBUM_MODELS.map((model) => [`${model.brand}\u0000${model.model}`, model]));

export function albumModelForVehicle(vehicle: { model3d?: string; brand: string; model: string }) {
  return (vehicle.model3d ? byKey.get(vehicle.model3d) : undefined)
    ?? byName.get(`${vehicle.brand}\u0000${vehicle.model}`);
}

export function albumMilestones(total = VEHICLE_ALBUM_MODELS.length) {
  return [25, 50, 75, 100].map((percent) => ({
    percent,
    count: Math.ceil(total * percent / 100),
  }));
}

export const VEHICLE_ALBUM_BRANDS = [...new Set(VEHICLE_ALBUM_MODELS.map((model) => model.brand))];
