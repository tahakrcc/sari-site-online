export type ClassifiedSection = 'rental';

export type ClassifiedCategory = { id: string; label: string; description: string; monogram: string };

export type ClassifiedListing = {
  id: string;
  section: ClassifiedSection;
  category: string;
  title: string;
  price: number;
  priceSuffix?: string;
  location: string;
  postedAt: string;
  monogram: string;
  seller: string;
  sellerId?: string;
  sellerRating: number;
  description: string;
  featured?: boolean;
  photoUrls?: string[];
  promotionExpiresAt?: string;
  publishedAtMs?: number;
  attributes: { label: string; value: string }[];
};

// Seed literalleri okunabilir kalsın diye Record; export'ta diziye çevrilir.
type ClassifiedSeed = Omit<ClassifiedListing, 'attributes'> & { attributes: Record<string, string> };

export const classifiedSections: Record<ClassifiedSection, { label: string; shortLabel: string; description: string; monogram: string; categories: ClassifiedCategory[] }> = {
  rental: {
    label: 'Araç Kiralama', shortLabel: 'Kiralık Araç', description: 'Günlük, haftalık ve aylık kiralık araçlar', monogram: 'AK',
    categories: [
      { id: 'economy', label: 'Ekonomik', description: 'Şehir içi ekonomik otomobiller', monogram: 'EK' },
      { id: 'sedan', label: 'Sedan', description: 'Konforlu sedan araçlar', monogram: 'SD' },
      { id: 'suv', label: 'SUV', description: 'SUV ve dört çeker araçlar', monogram: 'SV' },
      { id: 'commercial', label: 'Ticari', description: 'Panelvan ve hafif ticari', monogram: 'TC' },
      { id: 'luxury', label: 'Lüks', description: 'Üst segment ve özel araçlar', monogram: 'LX' },
      { id: 'motorcycle', label: 'Motosiklet', description: 'Scooter ve touring kiralama', monogram: 'MT' },
    ],
  },
};

const rawClassifiedListings: ClassifiedSeed[] = [
  { id: 'kiralik-auron-a5', section: 'rental', category: 'sedan', title: 'Auron A5 Otomatik', price: 2_450, priceSuffix: '/ gün', location: 'İstanbul, Havalimanı', postedAt: 'Müsait', monogram: 'A5', seller: 'Sarı Rent', sellerRating: 4.9, featured: true, description: 'Tam sigortalı, sınırsız kilometre seçenekli ve havalimanı teslim kiralık sedan.', attributes: { Marka: 'Auron', Model: 'A5', Yıl: '2025', Yakıt: 'Benzin', Vites: 'Otomatik', Depozito: '7.500 ₺', 'Günlük KM': '300 km' } },
  { id: 'kiralik-nord-xr', section: 'rental', category: 'suv', title: 'Nord XR 4x4', price: 4_200, priceSuffix: '/ gün', location: 'Ankara, Esenboğa', postedAt: 'Müsait', monogram: 'XR', seller: 'Başkent Rent', sellerRating: 4.8, description: 'Uzun yol ve arazi kullanımına uygun, kapsamlı sigortalı SUV.', attributes: { Marka: 'Nord', Model: 'XR', Yıl: '2024', Yakıt: 'Hibrit', Vites: 'Otomatik', Çekiş: '4x4', Depozito: '12.000 ₺' } },
  { id: 'kiralik-provan-c350', section: 'rental', category: 'commercial', title: 'Provan C350 Panelvan', price: 3_100, priceSuffix: '/ gün', location: 'İzmir, Bornova', postedAt: 'Müsait', monogram: 'C3', seller: 'Ege Filo', sellerRating: 4.7, description: 'Taşınma ve ticari işler için geniş hacimli, bakımlı panelvan.', attributes: { Marka: 'Provan', Model: 'C350', Yıl: '2023', Yakıt: 'Dizel', Vites: 'Manuel', 'Yük Hacmi': '13 m³', Depozito: '9.000 ₺' } },
  { id: 'kiralik-ravena-r900', section: 'rental', category: 'motorcycle', title: 'Ravena R900 Touring', price: 1_850, priceSuffix: '/ gün', location: 'Antalya, Muratpaşa', postedAt: 'Müsait', monogram: 'R9', seller: 'Akdeniz Moto Rent', sellerRating: 4.8, description: 'Kask ve yan çanta seçenekli, uzun yol donanımlı touring motosiklet.', attributes: { Marka: 'Ravena', Model: 'R900', Yıl: '2024', Yakıt: 'Benzin', Vites: 'Manuel', Depozito: '8.000 ₺' } },
];

// Görüntüleme/seed tipi: attributes dizi (Convex Türkçe nesne anahtarına izin vermez).
export const classifiedListings: ClassifiedListing[] = rawClassifiedListings.map((seed) => ({
  ...seed,
  attributes: Object.entries(seed.attributes).map(([label, value]) => ({ label, value })),
}));

export const isClassifiedSection = (value?: string): value is ClassifiedSection => value === 'rental';
