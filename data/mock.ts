import { getVehicleById } from '@/data/vehicles';
import { createOriginalBodyCondition, Listing } from '@/types/market';

type ListingSeed = Pick<Listing, 'id' | 'vehicleId' | 'price' | 'location' | 'sellerRating' | 'postedAt' | 'featured' | 'publishedAt'>;

const listingSeeds: ListingSeed[] = [
  { id: 'auron-a5', vehicleId: 'SSO-A82F-7821', price: 2_375_000, location: 'İstanbul, Kadıköy', sellerRating: 4.9, postedAt: '12 dk önce', featured: true },
  { id: 'velora-s7', vehicleId: 'SSO-C19K-4410', price: 1_840_000, location: 'Ankara, Çankaya', sellerRating: 4.7, postedAt: '28 dk önce' },
  { id: 'nord-xr', vehicleId: 'SSO-R77D-1089', price: 3_225_000, location: 'İzmir, Bornova', sellerRating: 5, postedAt: '41 dk önce', featured: true },
  { id: 'rivon-r3', vehicleId: 'SSO-P04V-9632', price: 1_295_000, location: 'Bursa, Nilüfer', sellerRating: 4.6, postedAt: '1 sa önce' },
  { id: 'ravena-r900', vehicleId: 'SSO-MT25-1108', price: 875_000, location: 'Antalya, Muratpaşa', sellerRating: 4.7, postedAt: '8 dk önce', featured: true },
  { id: 'maris-c41', vehicleId: 'SSO-DN41-2806', price: 19_900_000, location: 'Muğla, Bodrum', sellerRating: 4.9, postedAt: '19 dk önce', featured: true },
  { id: 'torq-x700', vehicleId: 'SSO-ATV7-0462', price: 510_000, location: 'Bolu, Merkez', sellerRating: 4.6, postedAt: '35 dk önce' },
  { id: 'nomad-l680', vehicleId: 'SSO-KRV6-2024', price: 4_790_000, location: 'İzmir, Urla', sellerRating: 4.7, postedAt: '52 dk önce' },
  { id: 'vektor-u900', vehicleId: 'SSO-UTV9-0088', price: 1_425_000, location: 'Ankara, Gölbaşı', sellerRating: 4.9, postedAt: '1 sa önce' },
  { id: 'eon-e6', vehicleId: 'SSO-EV66-2025', price: 2_575_000, location: 'İstanbul, Ataşehir', sellerRating: 4.6, postedAt: '14 dk önce', featured: true },
  { id: 'provan-c350', vehicleId: 'SSO-TCR3-0350', price: 1_485_000, location: 'Kocaeli, Gebze', sellerRating: 4.7, postedAt: '44 dk önce' },
  { id: 'auron-c12-classic', vehicleId: 'SSO-KLS8-1984', price: 1_250_000, location: 'İstanbul, Sarıyer', sellerRating: 4.9, postedAt: '2 sa önce', featured: true },
];

export const listings: Listing[] = listingSeeds.map((seed, index) => {
  const vehicle = getVehicleById(seed.vehicleId);
  if (!vehicle) throw new Error(`İlanın araç kaydı bulunamadı: ${seed.vehicleId}`);

  const roadVehicle = ['automobile', 'suv', 'electric', 'classic', 'commercial'].includes(vehicle.category ?? 'automobile');
  const bodyParts = createOriginalBodyCondition();
  if (seed.id === 'velora-s7') bodyParts.left_front_fender = 'painted';
  if (seed.id === 'rivon-r3') { bodyParts.right_front_door = 'local_paint'; bodyParts.front_bumper = 'painted'; }
  return {
    ...seed,
    publishedAt: seed.publishedAt ?? new Date(Date.parse('2026-08-12T09:45:00+03:00') - index * 11 * 60 * 1000).toISOString(),
    brand: vehicle.brand,
    model: vehicle.model,
    trim: vehicle.trim,
    year: vehicle.year,
    mileage: vehicle.mileage,
    seller: vehicle.currentOwner.displayName,
    sellerId: vehicle.currentOwner.id,
    fuel: vehicle.fuel,
    transmission: vehicle.transmission,
    color: vehicle.color,
    rarity: vehicle.rarity,
    specialName: vehicle.specialName,
    serialNumber: vehicle.serialNumber,
    category: vehicle.category ?? 'automobile',
    categoryLabel: vehicle.categoryLabel ?? 'Otomobil',
    bodyType: vehicle.bodyType,
    usageLabel: vehicle.usageLabel,
    description: vehicle.description,
    specifications: vehicle.specifications,
    mediaCount: vehicle.mediaCount,
    exchange: vehicle.exchange,
    sellerDeclaration: roadVehicle ? { bodyParts, damageRecordClaim: seed.id === 'rivon-r3' ? 18_500 : 0, airbagClaim: 'original', description: vehicle.description ?? `${vehicle.brand} ${vehicle.model} düzenli bakımlı ve kullanıma hazırdır. Tüm beyan bilgileri ilanda açıkça belirtilmiştir.` } : undefined,
  };
});

export const formatPrice = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} ₺`;
export const formatMileage = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} km`;
