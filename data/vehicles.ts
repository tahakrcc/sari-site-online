import { isValidVehicleId, Vehicle, VehicleOwner } from '@/types/vehicle';

const systemOwner: VehicleOwner = { id: 'system-market', displayName: 'Sistem Pazarı', type: 'system' };
const tkOwner: VehicleOwner = { id: 'player-tk-001', displayName: 'TK Motors', type: 'player' };
const keskinOwner: VehicleOwner = { id: 'player-keskin-011', displayName: 'Keskin Garage', type: 'player' };
const mertOwner: VehicleOwner = { id: 'player-mert-004', displayName: 'MertOto', type: 'player' };
const sariGarajOwner: VehicleOwner = { id: 'player-sari-016', displayName: 'Sarı Garaj', type: 'player' };

export const vehicles: Vehicle[] = [
  {
    id: 'SSO-A82F-7821', brand: 'Aurin', model: 'A4', trim: 'Advanced', year: 2022, mileage: 34_500,
    color: 'graphite', colorName: 'Grafit Gri', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: 2_410_000, lastSalePrice: 2_180_000, rarity: 'standard', createdAt: '2026-05-14T09:30:00Z',
    currentOwner: keskinOwner,
    ownershipHistory: [
      { id: 'own-a82f-1', owner: systemOwner, acquiredAt: '2026-05-14T09:30:00Z', acquiredPrice: 1_950_000, releasedAt: '2026-06-02T16:10:00Z' },
      { id: 'own-a82f-2', owner: keskinOwner, acquiredAt: '2026-06-02T16:10:00Z', acquiredPrice: 2_180_000 },
    ],
  },
  {
    id: 'SSO-C19K-4410', brand: 'BMV', model: '5.20i', trim: 'Luxury Line', year: 2020, mileage: 78_250,
    color: 'blue', colorName: 'Gece Mavisi', fuel: 'Dizel', transmission: 'Otomatik',
    marketValue: 1_790_000, lastSalePrice: 1_725_000, rarity: 'standard', createdAt: '2026-04-21T11:00:00Z',
    currentOwner: mertOwner,
    ownershipHistory: [
      { id: 'own-c19k-1', owner: systemOwner, acquiredAt: '2026-04-21T11:00:00Z', acquiredPrice: 1_580_000, releasedAt: '2026-05-19T13:25:00Z' },
      { id: 'own-c19k-2', owner: mertOwner, acquiredAt: '2026-05-19T13:25:00Z', acquiredPrice: 1_725_000 },
    ],
  },
  {
    id: 'SSO-R77D-1089', brand: 'Toyoda', model: 'C-HB', trim: 'Passion', year: 2023, mileage: 18_900,
    color: 'green', colorName: 'Orman Yeşili', fuel: 'Hibrit', transmission: 'Otomatik',
    marketValue: 3_180_000, lastSalePrice: 3_050_000, rarity: 'special', createdAt: '2026-06-11T08:15:00Z',
    currentOwner: tkOwner,
    category: 'suv', categoryLabel: 'Arazi, SUV & Pickup', bodyType: 'SUV', usageLabel: '18.900 km', mediaCount: 19, exchange: true,
    description: 'Dört çeker hibrit SUV. Yetkili servis bakımlı, koruma paketi ve kış lastiği seti mevcuttur.',
    specifications: [{ group: 'Motor ve Performans', label: 'Motor gücü', value: '245 hp' }, { group: 'Motor ve Performans', label: 'Çekiş', value: 'Akıllı 4x4' }, { group: 'Motor ve Performans', label: 'Tork', value: '420 Nm' }, { group: 'Donanım', label: 'Arazi modları', value: 'Kar · Kum · Çamur' }],
    ownershipHistory: [
      { id: 'own-r77d-1', owner: systemOwner, acquiredAt: '2026-06-11T08:15:00Z', acquiredPrice: 2_880_000, releasedAt: '2026-07-04T19:42:00Z' },
      { id: 'own-r77d-2', owner: tkOwner, acquiredAt: '2026-07-04T19:42:00Z', acquiredPrice: 3_050_000 },
    ],
  },
  {
    id: 'SSO-P04V-9632', brand: 'Opal', model: 'Korsa', trim: 'GS', year: 2019, mileage: 112_400,
    color: 'red', colorName: 'Bordo Kırmızı', fuel: 'Benzin', transmission: 'Manuel',
    marketValue: 1_260_000, lastSalePrice: 1_180_000, rarity: 'standard', createdAt: '2026-03-09T12:20:00Z',
    currentOwner: sariGarajOwner,
    ownershipHistory: [
      { id: 'own-p04v-1', owner: systemOwner, acquiredAt: '2026-03-09T12:20:00Z', acquiredPrice: 1_060_000, releasedAt: '2026-04-18T10:10:00Z' },
      { id: 'own-p04v-2', owner: sariGarajOwner, acquiredAt: '2026-04-18T10:10:00Z', acquiredPrice: 1_180_000 },
    ],
  },
  {
    id: 'SSO-TK1A-0042', brand: 'Volksberg', model: 'Bolo', trim: 'Style', year: 2021, mileage: 52_300,
    color: 'white', colorName: 'İnci Beyazı', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: 1_680_000, lastSalePrice: 1_590_000, rarity: 'standard', createdAt: '2026-05-30T14:00:00Z',
    currentOwner: tkOwner,
    ownershipHistory: [
      { id: 'own-tk1a-1', owner: systemOwner, acquiredAt: '2026-05-30T14:00:00Z', acquiredPrice: 1_450_000, releasedAt: '2026-06-22T17:30:00Z' },
      { id: 'own-tk1a-2', owner: tkOwner, acquiredAt: '2026-06-22T17:30:00Z', acquiredPrice: 1_590_000 },
    ],
  },
  {
    id: 'SSO-TK2V-0188', brand: 'Toyoda', model: 'Korolo', trim: 'Passion', year: 2022, mileage: 27_800,
    color: 'blue', colorName: 'Lacivert', fuel: 'Hibrit', transmission: 'Otomatik',
    marketValue: 2_320_000, lastSalePrice: 2_210_000, rarity: 'standard', createdAt: '2026-06-17T10:45:00Z',
    currentOwner: tkOwner,
    ownershipHistory: [
      { id: 'own-tk2v-1', owner: systemOwner, acquiredAt: '2026-06-17T10:45:00Z', acquiredPrice: 2_020_000, releasedAt: '2026-07-12T15:05:00Z' },
      { id: 'own-tk2v-2', owner: tkOwner, acquiredAt: '2026-07-12T15:05:00Z', acquiredPrice: 2_210_000 },
    ],
  },
];

const multiCategoryVehicles: Vehicle[] = [
  {
    id: 'SSO-EV66-2025', brand: 'Tesva', model: 'Modul 3', trim: 'Uzun Menzil', year: 2025, mileage: 12_800, color: 'blue', colorName: 'Okyanus Mavisi', fuel: 'Elektrik', transmission: 'Otomatik', marketValue: 2_480_000, lastSalePrice: 2_350_000, rarity: 'standard', createdAt: '2026-07-18T09:00:00Z', currentOwner: sariGarajOwner, ownershipHistory: [{ id: 'own-ev66-1', owner: systemOwner, acquiredAt: '2026-07-18T09:00:00Z', acquiredPrice: 2_190_000, releasedAt: '2026-07-29T11:00:00Z' }, { id: 'own-ev66-2', owner: sariGarajOwner, acquiredAt: '2026-07-29T11:00:00Z', acquiredPrice: 2_350_000 }], category: 'electric', categoryLabel: 'Elektrikli Araçlar', bodyType: 'Elektrikli Sedan', usageLabel: '12.800 km', mediaCount: 21, exchange: true, description: 'Uzun menzil bataryalı, ev ve hızlı şarj kabloları eksiksiz, yetkili servis bakımlı.', specifications: [{ group: 'Motor ve Performans', label: 'Batarya', value: '78 kWh' }, { group: 'Motor ve Performans', label: 'Menzil', value: '560 km WLTP' }, { group: 'Motor ve Performans', label: 'Motor gücü', value: '230 hp' }, { group: 'Donanım', label: 'Hızlı şarj', value: '170 kW DC' }],
  },
  {
    id: 'SSO-TCR3-0350', brand: 'Forde', model: 'Tranzit', trim: 'Jumbo', year: 2023, mileage: 64_200, color: 'white', colorName: 'Opak Beyaz', fuel: 'Dizel', transmission: 'Manuel', marketValue: 1_420_000, lastSalePrice: 1_310_000, rarity: 'standard', createdAt: '2026-06-25T08:00:00Z', currentOwner: mertOwner, ownershipHistory: [{ id: 'own-tcr3-1', owner: systemOwner, acquiredAt: '2026-06-25T08:00:00Z', acquiredPrice: 1_190_000, releasedAt: '2026-07-19T10:00:00Z' }, { id: 'own-tcr3-2', owner: mertOwner, acquiredAt: '2026-07-19T10:00:00Z', acquiredPrice: 1_310_000 }], category: 'commercial', categoryLabel: 'Ticari Araçlar', bodyType: 'Panelvan', usageLabel: '64.200 km', mediaCount: 15, exchange: false, description: 'Şirket kullanımı, bakımlı ve yük alanı temiz. Muayenesi yeni, lastikleri iyi durumdadır.', specifications: [{ group: 'Teknik Bilgiler', label: 'Azami yüklü ağırlık', value: '3.500 kg' }, { group: 'Teknik Bilgiler', label: 'Yük hacmi', value: '13 m³' }, { group: 'Motor ve Performans', label: 'Motor', value: '2.0 Dizel · 140 hp' }, { group: 'Donanım', label: 'Sürgülü kapı', value: 'Sağ' }],
  },
  {
    id: 'SSO-KLS8-1984', brand: 'Volksberg', model: 'Bugi', trim: 'Klasik', year: 1984, mileage: 146_000, color: 'red', colorName: 'Bordo', fuel: 'Benzin', transmission: 'Manuel', marketValue: 1_180_000, lastSalePrice: 990_000, rarity: 'rare', createdAt: '2026-04-12T09:00:00Z', currentOwner: keskinOwner, ownershipHistory: [{ id: 'own-kls8-1', owner: systemOwner, acquiredAt: '2026-04-12T09:00:00Z', acquiredPrice: 875_000, releasedAt: '2026-06-14T11:00:00Z' }, { id: 'own-kls8-2', owner: keskinOwner, acquiredAt: '2026-06-14T11:00:00Z', acquiredPrice: 990_000 }], category: 'classic', categoryLabel: 'Klasik Araçlar', bodyType: 'Coupe', usageLabel: '146.000 km', mediaCount: 24, exchange: true, description: 'Dönemine sadık kalınarak restore edilmiş, klasik araç tescilli ve kapalı garaj muhafazalı.', specifications: [{ group: 'Motor ve Performans', label: 'Motor', value: '2.0 Benzin · 115 hp' }, { group: 'Temel Bilgiler', label: 'Klasik tescili', value: 'Var' }, { group: 'Teknik Bilgiler', label: 'Restorasyon', value: '2021' }, { group: 'Donanım', label: 'Orijinal iç mekân', value: 'Korunmuş' }],
  },
  {
    id: 'SSO-MT25-1108', brand: 'Yamaho', model: 'Tenoro', trim: 'World Raid', year: 2024, mileage: 8_450,
    color: 'graphite', colorName: 'Mat Füme', fuel: 'Benzin', transmission: 'Manuel', marketValue: 845_000, lastSalePrice: 790_000, rarity: 'standard', createdAt: '2026-07-02T11:00:00Z', currentOwner: mertOwner,
    ownershipHistory: [{ id: 'own-mt25-1', owner: systemOwner, acquiredAt: '2026-07-02T11:00:00Z', acquiredPrice: 730_000, releasedAt: '2026-07-22T15:10:00Z' }, { id: 'own-mt25-2', owner: mertOwner, acquiredAt: '2026-07-22T15:10:00Z', acquiredPrice: 790_000 }],
    category: 'motorcycle', categoryLabel: 'Motosiklet', bodyType: 'Touring', usageLabel: '8.450 km', mediaCount: 18, exchange: true,
    description: 'Yetkili servis bakımlı, kapalı garaj muhafazalı. Çanta seti ve tur camı araçla birlikte verilecektir.',
    specifications: [{ group: 'Motor ve Performans', label: 'Motor hacmi', value: '895 cc' }, { group: 'Motor ve Performans', label: 'Motor gücü', value: '105 hp' }, { group: 'Temel Bilgiler', label: 'Silindir', value: '2' }, { group: 'Donanım', label: 'ABS / Çekiş kontrolü', value: 'Var' }],
  },
  {
    id: 'SSO-DN41-2806', brand: 'Azimo', model: '42', trim: 'Flybridge', year: 2022, mileage: 620,
    color: 'white', colorName: 'Deniz Beyazı', fuel: 'Dizel', transmission: 'Otomatik', marketValue: 18_750_000, lastSalePrice: 17_900_000, rarity: 'special', createdAt: '2026-05-19T08:30:00Z', currentOwner: keskinOwner,
    ownershipHistory: [{ id: 'own-dn41-1', owner: systemOwner, acquiredAt: '2026-05-19T08:30:00Z', acquiredPrice: 16_800_000, releasedAt: '2026-06-30T12:00:00Z' }, { id: 'own-dn41-2', owner: keskinOwner, acquiredAt: '2026-06-30T12:00:00Z', acquiredPrice: 17_900_000 }],
    category: 'marine', categoryLabel: 'Deniz Araçları', bodyType: 'Motoryat', usageLabel: '620 motor saati', mediaCount: 26, exchange: false,
    description: 'Türk bayraklı, bakımları tamamlanmış ve marinada bağlı motoryat. İki kamara, jeneratör, klima ve navigasyon paketi mevcuttur.',
    specifications: [{ group: 'Teknik Bilgiler', label: 'Uzunluk', value: '12,40 m' }, { group: 'Teknik Bilgiler', label: 'Genişlik', value: '4,05 m' }, { group: 'Motor ve Performans', label: 'Motor', value: '2 × 440 hp Dizel' }, { group: 'Donanım', label: 'Kamara / Yatak', value: '2 / 6' }],
  },
  {
    id: 'SSO-ATV7-0462', brand: 'Polariz', model: 'Sportsmon 570', trim: '4x4', year: 2025, mileage: 1_260,
    color: 'green', colorName: 'Orman Yeşili', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 485_000, lastSalePrice: 440_000, rarity: 'standard', createdAt: '2026-07-12T10:00:00Z', currentOwner: sariGarajOwner,
    ownershipHistory: [{ id: 'own-atv7-1', owner: systemOwner, acquiredAt: '2026-07-12T10:00:00Z', acquiredPrice: 395_000, releasedAt: '2026-07-28T09:20:00Z' }, { id: 'own-atv7-2', owner: sariGarajOwner, acquiredAt: '2026-07-28T09:20:00Z', acquiredPrice: 440_000 }],
    category: 'atv', categoryLabel: 'ATV', bodyType: 'Arazi ATV', usageLabel: '1.260 km', mediaCount: 14, exchange: true,
    description: 'Ruhsatlı ve plakalıdır. 4x4, diferansiyel kilidi, elektrikli vinç ve EPS direksiyon donanımlıdır.',
    specifications: [{ group: 'Motor ve Performans', label: 'Motor hacmi', value: '695 cc' }, { group: 'Motor ve Performans', label: 'Çekiş', value: '2x4 / 4x4' }, { group: 'Donanım', label: 'Elektrikli vinç', value: 'Var' }, { group: 'Temel Bilgiler', label: 'Ruhsat', value: 'Plakalı' }],
  },
  {
    id: 'SSO-KRV6-2024', brand: 'Adrio', model: 'Matriks 670', trim: 'Supreme', year: 2023, mileage: 31_500,
    color: 'white', colorName: 'İnci Beyazı', fuel: 'Dizel', transmission: 'Otomatik', marketValue: 4_650_000, lastSalePrice: 4_300_000, rarity: 'standard', createdAt: '2026-06-04T10:00:00Z', currentOwner: mertOwner,
    ownershipHistory: [{ id: 'own-krv6-1', owner: systemOwner, acquiredAt: '2026-06-04T10:00:00Z', acquiredPrice: 4_050_000, releasedAt: '2026-07-01T13:00:00Z' }, { id: 'own-krv6-2', owner: mertOwner, acquiredAt: '2026-07-01T13:00:00Z', acquiredPrice: 4_300_000 }],
    category: 'caravan', categoryLabel: 'Karavan', bodyType: 'Motokaravan', usageLabel: '31.500 km', mediaCount: 20, exchange: false,
    description: 'Dört mevsim izolasyonlu, güneş paneli ve bağımsız enerji sistemi bulunan tam donanımlı motokaravan.',
    specifications: [{ group: 'Teknik Bilgiler', label: 'Uzunluk', value: '6,80 m' }, { group: 'Donanım', label: 'Yatak kapasitesi', value: '4 kişi' }, { group: 'Donanım', label: 'Güneş paneli', value: '400 W' }, { group: 'Teknik Bilgiler', label: 'Temiz su', value: '120 L' }],
  },
  {
    id: 'SSO-UTV9-0088', brand: 'Kan-Am', model: 'Maverik X3', trim: 'Turbo', year: 2024, mileage: 2_980,
    color: 'red', colorName: 'Yarış Kırmızısı', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1_375_000, lastSalePrice: 1_250_000, rarity: 'special', createdAt: '2026-06-20T08:00:00Z', currentOwner: keskinOwner,
    ownershipHistory: [{ id: 'own-utv9-1', owner: systemOwner, acquiredAt: '2026-06-20T08:00:00Z', acquiredPrice: 1_160_000, releasedAt: '2026-07-15T12:00:00Z' }, { id: 'own-utv9-2', owner: keskinOwner, acquiredAt: '2026-07-15T12:00:00Z', acquiredPrice: 1_250_000 }],
    category: 'utv', categoryLabel: 'UTV', bodyType: 'Sport UTV', usageLabel: '2.980 km', mediaCount: 16, exchange: true,
    description: 'Sportif kullanım için hazırlanmış, kafes ve süspansiyon paketi bulunan temiz UTV.',
    specifications: [{ group: 'Motor ve Performans', label: 'Motor hacmi', value: '875 cc' }, { group: 'Motor ve Performans', label: 'Çekiş', value: '4x4' }, { group: 'Donanım', label: 'Koltuk', value: '2 kişi' }, { group: 'Donanım', label: 'EPS', value: 'Var' }],
  },
];

vehicles.push(...multiCategoryVehicles);

if (vehicles.some((vehicle) => !isValidVehicleId(vehicle.id))) {
  throw new Error('Geçersiz araç kimliği tespit edildi.');
}

export function getVehicleById(vehicleId: string) {
  return vehicles.find((vehicle) => vehicle.id === vehicleId);
}
