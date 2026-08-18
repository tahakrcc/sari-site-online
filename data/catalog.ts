import { VehicleCategory, VehicleColor, VehicleFuel, VehicleTransmission } from '@/types/vehicle';
import type { VehicleSilhouette } from '@/data/vehicleVisuals';

export type VehicleCatalogModel = {
  name: string;
  // Convex storage'daki glb slug'ı (components/3d/VehicleModel bunu yükler).
  model3d: string;
  trims: string[];
  defaultFuel: VehicleFuel;
  defaultTransmission: VehicleTransmission;
  baseMarketValue: number;
  category: VehicleCategory;
  bodyType: string;
  silhouette: VehicleSilhouette;
};

export type VehicleCatalogBrand = {
  name: string;
  models: VehicleCatalogModel[];
};

// Gerçek marka/modellerin KVKK/telif için değiştirilmiş (tanınır) sürümleri.
// SADECE Meshy 3D modeli (glb) olan marka/modeller listelenir; her modelin
// `model3d` slug'ı Convex storage'daki dosyayla birebir eşleşir.
const m = (
  model3d: string,
  name: string,
  category: VehicleCategory,
  silhouette: VehicleSilhouette,
  bodyType: string,
  defaultFuel: VehicleFuel,
  defaultTransmission: VehicleTransmission,
  baseMarketValue: number,
  trims: string[],
): VehicleCatalogModel => ({ model3d, name, category, silhouette, bodyType, defaultFuel, defaultTransmission, baseMarketValue, trims });

export const vehicleCatalog: VehicleCatalogBrand[] = [
  // ————— Otomobil / SUV —————
  { name: 'Aurin', models: [ // Audi
    m('aurin-a4', 'A4', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 2_950_000, ['Advanced', 'S-line']),
    m('aurin-q5', 'Q5', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 4_100_000, ['Advanced', 'S-line']),
  ]},
  { name: 'BMV', models: [ // BMW
    m('bmv-320i', '3.20i', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 3_050_000, ['Luxury Line', 'M Sport']),
    m('bmv-520i', '5.20i', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 4_050_000, ['Luxury Line', 'M Sport']),
  ]},
  { name: 'Mersoo', models: [ // Mercedes
    m('mersoo-a', 'A', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 2_150_000, ['Style', 'AMG']),
    m('mersoo-e', 'E', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 4_300_000, ['Exclusive', 'AMG']),
  ]},
  { name: 'Volksberg', models: [ // Volkswagen
    m('volksberg-golv', 'Golv', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_650_000, ['Impression', 'R-Line']),
    m('volksberg-tigan', 'Tigan', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_750_000, ['Life', 'R-Line']),
  ]},
  { name: 'Renoo', models: [ // Renault
    m('renoo-klio', 'Klio', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_150_000, ['Touch', 'Icon']),
    m('renoo-megan', 'Megan', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 1_650_000, ['Touch', 'Icon']),
  ]},
  { name: 'Forde', models: [ // Ford
    m('forde-fiesto', 'Fiesto', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 1_050_000, ['Trend', 'Titanium']),
    m('forde-fokus', 'Fokus', 'automobile', 'hatchback', 'Hatchback', 'Dizel', 'Otomatik', 1_450_000, ['Titanium', 'ST-Line']),
  ]},
  { name: 'Opal', models: [ // Opel
    m('opal-korsa', 'Korsa', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_050_000, ['Edition', 'GS']),
    m('opal-astro', 'Astro', 'automobile', 'hatchback', 'Hatchback', 'Dizel', 'Otomatik', 1_450_000, ['Edition', 'GS']),
  ]},
  { name: 'Toyoda', models: [ // Toyota
    m('toyoda-korolo', 'Korolo', 'automobile', 'sedan', 'Sedan', 'Hibrit', 'Otomatik', 1_650_000, ['Vision', 'Passion']),
    m('toyoda-hilox', 'Hilox', 'suv', 'suv', 'Pickup', 'Dizel', 'Otomatik', 2_950_000, ['Adventure', 'GR-S']),
  ]},
  { name: 'Hyundo', models: [ // Hyundai
    m('hyundo-i20', 'i20', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_100_000, ['Jump', 'Style']),
    m('hyundo-aksen', 'Aksen', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 1_250_000, ['Style', 'Elite']),
    m('hyundo-tukson', 'Tukson', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_550_000, ['Prime', 'Elite']),
  ]},
  { name: 'Pejo', models: [ // Peugeot
    m('pejo-3008', '3008', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_650_000, ['Allure', 'GT']),
  ]},
  { name: 'Honva', models: [ // Honda
    m('honva-civik', 'Civik', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 1_950_000, ['Elegance', 'Sport']),
    m('honva-crb', 'CR-B', 'suv', 'suv', 'SUV', 'Hibrit', 'Otomatik', 2_850_000, ['Executive', 'Advance']),
  ]},
  { name: 'Fiot', models: [ // Fiat
    m('fiot-egeo', 'Egeo', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Manuel', 1_050_000, ['Easy', 'Urban']),
    m('fiot-pando', 'Pando', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 700_000, ['Pop', 'City Cross']),
  ]},
  // ————— Elektrikli —————
  { name: 'Tesva', models: [ // Tesla
    m('tesva-modul-3', 'Modul 3', 'electric', 'fastback', 'Elektrikli Sedan', 'Elektrik', 'Otomatik', 2_550_000, ['Standart Menzil', 'Uzun Menzil', 'Performans']),
    m('tesva-modul-y', 'Modul Y', 'electric', 'suv', 'Elektrikli SUV', 'Elektrik', 'Otomatik', 2_950_000, ['Uzun Menzil', 'Performans']),
  ]},
  { name: 'Tugg', models: [ // Togg (yerli)
    m('tugg-t10s', 'T10Ş', 'electric', 'suv', 'Elektrikli SUV', 'Elektrik', 'Otomatik', 1_950_000, ['V1', 'V2']),
    m('tugg-t10f', 'T10F', 'electric', 'fastback', 'Elektrikli Sedan', 'Elektrik', 'Otomatik', 2_050_000, ['V1', 'V2']),
  ]},

  // ————— Motosiklet —————
  { name: 'Yamaho', models: [ // Yamaha
    m('yamaho-mt07', 'MT-07', 'motorcycle', 'motorcycle', 'Naked', 'Benzin', 'Manuel', 420_000, ['Standart', 'ABS']),
    m('yamaho-r25', 'R25', 'motorcycle', 'motorcycle', 'Sport', 'Benzin', 'Manuel', 380_000, ['Standart']),
  ]},
  { name: 'Kawasoo', models: [ // Kawasaki
    m('kawasoo-ninjo-400', 'Ninjo 400', 'motorcycle', 'motorcycle', 'Sport', 'Benzin', 'Manuel', 480_000, ['Standart', 'ABS']),
    m('kawasoo-z900', 'Z900', 'motorcycle', 'motorcycle', 'Naked', 'Benzin', 'Manuel', 720_000, ['Standart', 'SE']),
  ]},
  { name: 'Suzuko', models: [ // Suzuki
    m('suzuko-gsr-750', 'GSŞ-R 750', 'motorcycle', 'motorcycle', 'Sport', 'Benzin', 'Manuel', 650_000, ['Standart']),
    m('suzuko-vstrom-650', 'V-Ström 650', 'motorcycle', 'motorcycle', 'Touring', 'Benzin', 'Manuel', 720_000, ['Standart', 'XT']),
  ]},

  // ————— Deniz araçları —————
  { name: 'Benetto', models: [ // Beneteau
    m('benetto-antaros', 'Antaros 7', 'marine', 'boat', 'Day Cruiser', 'Dizel', 'Otomatik', 4_500_000, ['Standart', 'Comfort']),
  ]},
  { name: 'Azimo', models: [ // Azimut
    m('azimo-42', '42', 'marine', 'boat', 'Motoryat', 'Dizel', 'Otomatik', 22_000_000, ['Flybridge']),
  ]},
  { name: 'Zodyo', models: [ // Zodiac
    m('zodyo-medlayn', 'Medlayn 6', 'marine', 'boat', 'RIB', 'Benzin', 'Otomatik', 1_400_000, ['Standart', 'NEO']),
  ]},

  // ————— ATV / UTV —————
  { name: 'Polariz', models: [ // Polaris
    m('polariz-sportsmon-570', 'Sportsmon 570', 'atv', 'atv', 'Arazi ATV', 'Benzin', 'Otomatik', 480_000, ['EPS', '4x4']),
    m('polariz-sportsmon-1000', 'Sportsmon 1000', 'atv', 'atv', 'Arazi ATV', 'Benzin', 'Otomatik', 850_000, ['XP', 'Ultimate']),
    m('polariz-rsr-1000', 'RŞR 1000', 'utv', 'utv', 'Sport UTV', 'Benzin', 'Otomatik', 1_450_000, ['Premium', 'Ultimate']), // RZR
  ]},
  { name: 'Kan-Am', models: [ // Can-Am
    m('kanam-outlandor-650', 'Outlandör 650', 'atv', 'atv', 'Arazi ATV', 'Benzin', 'Otomatik', 720_000, ['DPS', 'XT']),
    m('kanam-maverik-x3', 'Maverik X3', 'utv', 'utv', 'Sport UTV', 'Benzin', 'Otomatik', 1_850_000, ['Turbo', 'Turbo RR']), // Maverick
  ]},
  { name: 'SF Moto', models: [ // CFMoto
    m('sfmoto-cforce-625', 'CForce 625', 'atv', 'atv', 'Arazi ATV', 'Benzin', 'Otomatik', 420_000, ['Touring', 'EPS']),
    m('sfmoto-uforce-1000', 'UForce 1000', 'utv', 'utv', 'İş UTV', 'Benzin', 'Otomatik', 950_000, ['Standart', 'EPS']),
  ]},

  // ————— Karavan —————
  { name: 'Adrio', models: [ // Adria
    m('adrio-matriks', 'Matriks 670', 'caravan', 'caravan', 'Motokaravan', 'Dizel', 'Otomatik', 4_600_000, ['Plus', 'Supreme']),
    m('adrio-alteo', 'Alteo 472', 'caravan', 'caravan', 'Çekme Karavan', 'Dizel', 'Manuel', 1_450_000, ['Standart']),
  ]},
  { name: 'Haymer', models: [ // Hymer
    m('haymer-bklas', 'B-Klas 580', 'caravan', 'caravan', 'Motokaravan', 'Dizel', 'Otomatik', 6_800_000, ['ModernComfort']),
  ]},
  { name: 'Knauz', models: [ // Knaus
    m('knauz-boks-540', 'Boks 540', 'caravan', 'caravan', 'Motokaravan', 'Dizel', 'Otomatik', 4_200_000, ['Boxstar']),
  ]},
];

// (brand, model) → glb slug. VehicleCanvas bununla 3D modeli çözer.
const slugIndex = new Map<string, string>();
for (const brand of vehicleCatalog) {
  for (const model of brand.models) slugIndex.set(`${brand.name}__${model.name}`, model.model3d);
}
export function vehicleModelSlug(brand?: string, model?: string): string | undefined {
  if (!brand || !model) return undefined;
  return slugIndex.get(`${brand}__${model}`);
}

// Bazı glb'ler ters (180°) veya başka yöne bakabilir. Otomatik hizalama (uzun eksen → X)
// çoğu modeli düzeltir; hâlâ arkası dönük görünenler için buraya slug'a göre ek yaw
// (radyan) girilir. Örn. ters bakan bir model için:  'renoo-klio': Math.PI
const modelYawOverride: Record<string, number> = {};

// Modelin yön düzeltmesi (radyan). VehicleModel headingOffset olarak kullanır.
export function vehicleModelYaw(slug?: string): number {
  return (slug && modelYawOverride[slug]) || 0;
}

// Galeri/vitrin sergileme açısı: aracı galeri cephesine (+Z) döndürür, hafif çapraz verir.
// Hem galeri vitrini hem de bina arka planlı tekil görünüm (fotoğraf stüdyosu) bunu kullanır
// ki araç her yerde "düz" (öne dönük) dursun, yan durmasın.
export const GALLERY_CAR_HEADING = Math.PI / 2 - Math.PI / 8;

export const vehicleColors: { value: VehicleColor; label: string }[] = [
  { value: 'graphite', label: 'Grafit Gri' },
  { value: 'blue', label: 'Gece Mavisi' },
  { value: 'red', label: 'Bordo Kırmızı' },
  { value: 'white', label: 'İnci Beyazı' },
  { value: 'green', label: 'Orman Yeşili' },
];
