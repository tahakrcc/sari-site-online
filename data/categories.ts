import { VehicleCategory } from '@/types/vehicle';

export type MarketCategory = { id: VehicleCategory | 'all'; label: string; shortLabel: string; description: string; monogram: string };

export const marketCategories: MarketCategory[] = [
  { id: 'all', label: 'Tüm Vasıtalar', shortLabel: 'Tümü', description: 'Bütün kara ve deniz araçları', monogram: 'VA' },
  { id: 'automobile', label: 'Otomobil', shortLabel: 'Otomobil', description: 'Sedan, hatchback, coupe ve spor', monogram: 'OT' },
  { id: 'suv', label: 'Arazi, SUV & Pickup', shortLabel: 'SUV', description: 'SUV, 4x4 ve pickup araçlar', monogram: '4X' },
  { id: 'electric', label: 'Elektrikli Araçlar', shortLabel: 'Elektrikli', description: 'Elektrikli otomobil ve mobilite', monogram: 'EV' },
  { id: 'motorcycle', label: 'Motosiklet', shortLabel: 'Motor', description: 'Naked, touring, scooter ve enduro', monogram: 'MT' },
  { id: 'commercial', label: 'Ticari Araçlar', shortLabel: 'Ticari', description: 'Minivan, panelvan, kamyon ve çekici', monogram: 'TA' },
  { id: 'marine', label: 'Deniz Araçları', shortLabel: 'Deniz', description: 'Yat, tekne, motoryat ve jet ski', monogram: 'DZ' },
  { id: 'caravan', label: 'Karavan', shortLabel: 'Karavan', description: 'Motokaravan ve çekme karavan', monogram: 'KR' },
  { id: 'classic', label: 'Klasik Araçlar', shortLabel: 'Klasik', description: 'Koleksiyonluk klasik vasıtalar', monogram: 'KL' },
  { id: 'scrap', label: 'Hurda Araçlar', shortLabel: 'Hurda', description: 'Hurdalığa ayrılmış onarım bekleyen araçlar.', monogram: 'H' },
  { id: 'atv', label: 'ATV', shortLabel: 'ATV', description: 'Arazi ve iş tipi ATV modelleri', monogram: 'AT' },
  { id: 'utv', label: 'UTV', shortLabel: 'UTV', description: 'Sportif ve iş tipi yan yana araçlar', monogram: 'UT' },
];

export const categoryMeta = (id?: VehicleCategory) => marketCategories.find((category) => category.id === (id ?? 'automobile')) ?? marketCategories[1];
