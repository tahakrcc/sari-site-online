import type { VehicleCategory } from '@/types/vehicle';
import { vehicleCatalog } from '@/data/catalog';

export type VehicleSilhouette = 'sedan' | 'fastback' | 'hatchback' | 'suv' | 'van' | 'motorcycle' | 'boat' | 'atv' | 'utv' | 'caravan' | 'classic';
export type HeadlightStyle = 'normal' | 'sharp' | 'wide' | 'led-strip' | 'blocky' | 'large' | 'round' | 'single' | 'none';
// Marka yüzü: ön ızgara karakteri. Modelleri markasına göre tanınır kılar.
export type GrilleStyle = 'mesh' | 'kidney' | 'slats' | 'wide' | 'chrome' | 'ev' | 'none';

export type VehicleVisualConfig = {
  silhouette: VehicleSilhouette;
  bodySize: [number, number, number];
  cabinSize: [number, number, number];
  cabinOffset: [number, number, number];
  wheelSize: [number, number, number];
  wheelY: number;
  wheelZ: number;
  grille: boolean;
  grilleStyle: GrilleStyle;
  headlightStyle: HeadlightStyle;
  hoodLength: number;
  trunkLength: number;
  mirrorHeight: number;
  roofRails?: boolean;
};

// Her silüet için 3D ölçü preseti (gövde tipi). Marka yüzü (ızgara + far) ayrıca
// brandSignatures'tan gelir; ikisi birleşince model gerçeğine yakın tanınır olur.
const silhouettePresets: Record<VehicleSilhouette, VehicleVisualConfig> = {
  sedan: visual('sedan', [2.1, 0.65, 4.6], [1.58, 0.5, 2.05], [0, 0.55, -0.28], [0.4, 0.4, 0.3], -0.25, 1.5, 'sharp', 1.16, 0.72, 'mesh'),
  fastback: visual('fastback', [2.12, 0.72, 4.78], [1.75, 0.58, 2.42], [0, 0.64, -0.18], [0.38, 0.38, 0.28], -0.3, 1.54, 'led-strip', 1.08, 0.65, 'ev', false, false),
  hatchback: visual('hatchback', [1.88, 0.72, 4.08], [1.6, 0.68, 2.36], [0, 0.65, -0.34], [0.36, 0.36, 0.26], -0.3, 1.3, 'normal', 0.84, 0.38, 'slats'),
  suv: visual('suv', [2.22, 1.02, 4.95], [1.92, 0.72, 2.82], [0, 0.86, -0.2], [0.51, 0.51, 0.35], -0.5, 1.62, 'blocky', 1.02, 0.62, 'mesh', true),
  van: visual('van', [2.22, 1.82, 5.42], [2.1, 0.12, 2.05], [0, 0.96, 1.3], [0.41, 0.41, 0.35], -0.8, 1.72, 'large', 0.62, 1.65, 'wide'),
  motorcycle: visual('motorcycle', [0.78, 0.62, 2.18], [0.68, 0.38, 0.95], [0, 0.54, -0.08], [0.41, 0.41, 0.14], -0.3, 0.82, 'single', 0.42, 0.28, 'none', false, false),
  boat: visual('boat', [2.52, 1.18, 6.52], [2.02, 1.18, 3.02], [0, 1.2, 0.5], [0, 0, 0], 0, 0, 'none', 1.5, 1.1, 'none', false, false),
  atv: visual('atv', [1.18, 0.72, 2.18], [0.72, 0.36, 0.86], [0, 0.58, -0.1], [0.44, 0.44, 0.24], -0.34, 0.72, 'blocky', 0.48, 0.36, 'mesh'),
  utv: visual('utv', [1.62, 0.82, 3.02], [1.42, 0.78, 1.46], [0, 0.78, -0.18], [0.5, 0.5, 0.3], -0.46, 0.98, 'blocky', 0.66, 0.46, 'mesh', true),
  caravan: visual('caravan', [2.28, 1.9, 6.25], [2.16, 0.18, 3.45], [0, 1.02, -0.48], [0.43, 0.43, 0.34], -0.82, 1.9, 'large', 0.72, 1.42, 'wide'),
  classic: visual('classic', [1.86, 0.68, 4.25], [1.5, 0.58, 1.82], [0, 0.6, -0.18], [0.34, 0.34, 0.25], -0.29, 1.34, 'round', 1.12, 0.66, 'chrome'),
};

// Marka yüzü imzaları (gerçek markaların karakterine gönderme). Yol araçlarına
// uygulanır; motosiklet/tekne gibi tipler kendi preset yüzünü korur.
type BrandSignature = { grille: GrilleStyle; headlight: HeadlightStyle };
const brandSignatures: Record<string, BrandSignature> = {
  Aurin: { grille: 'mesh', headlight: 'sharp' },      // Audi tek çerçeve ızgara
  BMV: { grille: 'kidney', headlight: 'sharp' },       // BMW böbrek ızgara
  Mersoo: { grille: 'chrome', headlight: 'wide' },     // Mercedes yıldız/krom
  Volksberg: { grille: 'slats', headlight: 'normal' },
  Renoo: { grille: 'slats', headlight: 'normal' },
  Forde: { grille: 'mesh', headlight: 'wide' },
  Opal: { grille: 'wide', headlight: 'led-strip' },    // Opel Vizor
  Toyoda: { grille: 'wide', headlight: 'sharp' },
  Hyundo: { grille: 'mesh', headlight: 'led-strip' },
  Pejo: { grille: 'mesh', headlight: 'sharp' },
  Dacio: { grille: 'slats', headlight: 'normal' },
  Honva: { grille: 'slats', headlight: 'wide' },
  Fiot: { grille: 'slats', headlight: 'round' },
  Tesva: { grille: 'ev', headlight: 'led-strip' },     // kapalı ön (elektrik)
  Tugg: { grille: 'ev', headlight: 'led-strip' },
};

const ROAD_SILHOUETTES = new Set<VehicleSilhouette>(['sedan', 'fastback', 'hatchback', 'suv', 'classic', 'van']);

// Katalogdaki her marka:model için: gövde = silüet preseti, yüz = marka imzası.
const configs: Record<string, VehicleVisualConfig> = {};
for (const brand of vehicleCatalog) {
  const sig = brandSignatures[brand.name];
  for (const model of brand.models) {
    const base = silhouettePresets[model.silhouette];
    const key = `${brand.name}:${model.name}`.toLocaleLowerCase('en-US');
    if (sig && ROAD_SILHOUETTES.has(model.silhouette)) {
      const grilleStyle = base.grilleStyle === 'ev' ? 'ev' : sig.grille; // elektrik gövde kapalı kalır
      configs[key] = {
        ...base,
        grilleStyle,
        grille: grilleStyle !== 'ev' && grilleStyle !== 'none',
        headlightStyle: base.headlightStyle === 'led-strip' && base.silhouette === 'fastback' ? 'led-strip' : sig.headlight,
      };
    } else {
      configs[key] = base;
    }
  }
}
configs.scrap = {
  previewScale: 1.0,
  previewOffset: { x: 0, y: -0.2, z: 0 },
  garageScale: 1.0,
  garageOffset: { x: 0, y: -0.2, z: 0 },
  materials: {
    body: { metalness: 0.2, roughness: 0.9, clearcoat: 0 },
    glass: { transmission: 0.8, opacity: 0.9, roughness: 0.3, metalness: 0.1 },
    rims: { metalness: 0.6, roughness: 0.6, color: '#404040' },
    tires: { metalness: 0.1, roughness: 0.9, color: '#1A1A1A' }
  }
} as any;

const categoryFallbacks: Record<VehicleCategory, VehicleVisualConfig> = {
  automobile: silhouettePresets.sedan,
  classic: silhouettePresets.classic,
  suv: silhouettePresets.suv,
  electric: silhouettePresets.fastback,
  commercial: silhouettePresets.van,
  motorcycle: silhouettePresets.motorcycle,
  marine: silhouettePresets.boat,
  atv: silhouettePresets.atv,
  utv: silhouettePresets.utv,
  caravan: silhouettePresets.caravan,
  scrap: silhouettePresets.sedan,
};

export function getVehicleVisualConfig(brand?: string, model?: string, category: VehicleCategory = 'automobile') {
  const key = `${brand ?? ''}:${model ?? ''}`.toLocaleLowerCase('en-US');
  return configs[key] ?? categoryFallbacks[category] ?? categoryFallbacks.automobile;
}

function visual(
  silhouette: VehicleSilhouette,
  bodySize: [number, number, number],
  cabinSize: [number, number, number],
  cabinOffset: [number, number, number],
  wheelSize: [number, number, number],
  wheelY: number,
  wheelZ: number,
  headlightStyle: HeadlightStyle,
  hoodLength: number,
  trunkLength: number,
  grilleStyle: GrilleStyle = 'slats',
  roofRails = false,
  grille = true,
): VehicleVisualConfig {
  return { silhouette, bodySize, cabinSize, cabinOffset, wheelSize, wheelY, wheelZ, grille, grilleStyle, headlightStyle, hoodLength, trunkLength, mirrorHeight: cabinOffset[1] + cabinSize[1] * 0.15, roofRails };
}
