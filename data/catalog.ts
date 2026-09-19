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
    m('aurin-rs7', 'RS7', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 13_000_000, ['4.0 TFSI', 'Performance']),
  ]},
  { name: 'BMV', models: [ // BMW
    m('bmv-320i', '3.20i', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 3_050_000, ['Luxury Line', 'M Sport']),
    m('bmv-520i', '5.20i', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 4_050_000, ['Luxury Line', 'M Sport']),
    m('bmv-m4', 'M4 Cabrio', 'automobile', 'fastback', 'Coupe', 'Benzin', 'Otomatik', 11_000_000, ['Competition', 'CS']),
  ]},
  { name: 'Mersoo', models: [ // Mercedes
    m('mersoo-a', 'A', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 2_150_000, ['Style', 'AMG']),
    m('mersoo-e', 'E', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 4_300_000, ['Exclusive', 'AMG']),
    m('mersoo-g63', 'G63 AMG', 'suv', 'suv', 'SUV', 'Benzin', 'Otomatik', 20_000_000, ['AMG', 'Edition']),
    m('mersoo-sl63', 'SL63 AMG', 'automobile', 'fastback', 'Coupe', 'Benzin', 'Otomatik', 13_000_000, ['AMG', 'Roadster']),
    m('mersoo-s680', 'Maybo S680', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 28_000_000, ['Maybo', 'First Class']),
  ]},
  { name: 'Volksberg', models: [ // Volkswagen
    m('volksberg-golv', 'Golv', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_650_000, ['Impression', 'R-Line']),
    m('volksberg-tigan', 'Tigan', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_750_000, ['Life', 'R-Line']),
    m('volksberg-passot', 'Passot', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 2_400_000, ['Impression', 'R-Line']),
  ]},
  { name: 'Renoo', models: [ // Renault
    m('renoo-klio', 'Klio', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_150_000, ['Touch', 'Icon']),
    m('renoo-megan', 'Megan', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 1_650_000, ['Touch', 'Icon']),
  ]},
  { name: 'Forde', models: [ // Ford
    m('forde-fiesto', 'Fiesto', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 1_050_000, ['Trend', 'Titanium']),
    m('forde-fokus', 'Fokus', 'automobile', 'hatchback', 'Hatchback', 'Dizel', 'Otomatik', 1_450_000, ['Titanium', 'ST-Line']),
    m('forde-mustan-69', 'Mustan 1969', 'classic', 'classic', 'Klasik', 'Benzin', 'Manuel', 12_000_000, ['Boss 429', 'Mach 1']),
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
    m('pejo-206', '206', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 400_000, ['XR', 'XT']),
    m('pejo-301', '301', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Manuel', 800_000, ['Active', 'Allure']),
  ]},
  { name: 'Honva', models: [ // Honda
    m('honva-civik', 'Civik', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 1_950_000, ['Elegance', 'Sport']),
    m('honva-crb', 'CR-B', 'suv', 'suv', 'SUV', 'Hibrit', 'Otomatik', 2_850_000, ['Executive', 'Advance']),
    m('honva-cbr1000', 'CBR1000', 'motorcycle', 'motorcycle', 'Sport', 'Benzin', 'Manuel', 1_200_000, ['Standart', 'SP']),
  ]},
  { name: 'Fiot', models: [ // Fiat
    m('fiot-egeo', 'Egeo', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Manuel', 1_050_000, ['Easy', 'Urban']),
    m('fiot-pando', 'Pando', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 700_000, ['Pop', 'City Cross']),
  ]},
  { name: 'Sitron', models: [ // Citroen
    m('sitron-c3', 'C3', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Manuel', 950_000, ['Feel', 'Shine']),
  ]},
  { name: 'Skodo', models: [ // Skoda
    m('skodo-oktavo', 'Oktavo', 'automobile', 'sedan', 'Sedan', 'Dizel', 'Otomatik', 1_750_000, ['Elite', 'RS']),
  ]},
  { name: 'Volvi', models: [ // Volvo
    m('volvi-s60', 'S60', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 2_400_000, ['Momentum', 'R-Design']),
    m('volvi-xc60', 'XC60', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 3_600_000, ['Momentum', 'Inscription']),
  ]},
  { name: 'Minor', models: [ // MINI
    m('minor-coopor', 'Coopor', 'automobile', 'hatchback', 'Hatchback', 'Benzin', 'Otomatik', 1_900_000, ['One', 'Coopor']),
    m('minor-coopor-s', 'Coopor S Cabrio', 'automobile', 'hatchback', 'Cabrio', 'Benzin', 'Otomatik', 2_600_000, ['S', 'JCW']),
  ]},
  { name: 'Dacyo', models: [ // Dacia
    m('dacyo-dustor', 'Dustor', 'suv', 'suv', 'SUV', 'Dizel', 'Manuel', 1_350_000, ['Comfort', 'Prestige']),
  ]},
  { name: 'Nisson', models: [ // Nissan
    m('nisson-kaskay', 'Kaskay', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_100_000, ['Visia', 'Tekna']),
  ]},
  { name: 'Kya', models: [ // Kia
    m('kya-sportag', 'Sportag', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 2_500_000, ['Comfort', 'GT-Line']),
  ]},
  { name: 'Mitsuba', models: [ // Mitsubishi
    m('mitsuba-l200', 'L200', 'suv', 'suv', 'Pickup', 'Dizel', 'Manuel', 2_400_000, ['Intense', 'Titan']),
  ]},
  { name: 'Jipp', models: [ // Jeep
    m('jipp-wranglor', 'Wranglor', 'suv', 'suv', 'SUV', 'Benzin', 'Otomatik', 4_500_000, ['Sport', 'Rubicon']),
  ]},
  { name: 'Masero', models: [ // Maserati
    m('masero-gibli', 'Gibli', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Otomatik', 7_000_000, ['GT', 'Modena']),
  ]},
  { name: 'Land Rovor', models: [ // Land Rover
    m('landrovor-defendor', 'Defendor', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 7_500_000, ['90', '110']),
  ]},
  { name: 'Range Rovor', models: [ // Range Rover
    m('rangerovor-sport', 'Sport', 'suv', 'suv', 'SUV', 'Dizel', 'Otomatik', 11_000_000, ['HSE', 'Autobiography']),
  ]},
  { name: 'Ferroni', models: [ // Ferrari
    m('ferroni-458', '458', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 28_000_000, ['Italia', 'Speciale']),
    m('ferroni-f8', 'F8', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 45_000_000, ['Tributo', 'Spider']),
  ]},
  { name: 'Lamborni', models: [ // Lamborghini
    m('lamborni-huraco', 'Huraco', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 42_000_000, ['EVO', 'Spyder']),
    m('lamborni-aventor', 'Aventor', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 65_000_000, ['LP700', 'SVJ']),
  ]},
  { name: 'Bugarti', models: [ // Bugatti
    m('bugarti-charon', 'Charon', 'automobile', 'fastback', 'Spor', 'Benzin', 'Otomatik', 250_000_000, ['Standart', 'Super Sport']),
  ]},
  { name: 'Tovas', models: [ // Tofaş (yerli)
    m('tovas-sahin', 'Sahin', 'automobile', 'sedan', 'Sedan', 'Benzin', 'Manuel', 300_000, ['S', 'SLX']),
  ]},
  // ————— Klasik / Koleksiyon —————
  { name: 'Chevron', models: [ // Chevrolet (klasik)
    m('chevron-impalo-67', 'Impalo 1967', 'classic', 'classic', 'Klasik', 'Benzin', 'Otomatik', 4_000_000, ['SS', 'Custom']),
  ]},
  { name: 'Dodgo', models: [ // Dodge (klasik)
    m('dodgo-charjer-70', 'Charjer 1970', 'classic', 'classic', 'Klasik', 'Benzin', 'Manuel', 8_000_000, ['R/T', '440']),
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

  { name: 'Harvin', models: [ // Harley-Davidson
    m('harvin-roadking', 'Road King', 'motorcycle', 'motorcycle', 'Cruiser', 'Benzin', 'Manuel', 1_700_000, ['Classic', 'Special']),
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
