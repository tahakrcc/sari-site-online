import { isListingPromoted } from './promotion';

export type ListingFeedSortMode = 'recommended' | 'newest' | 'priceLow' | 'priceHigh';

type OrderableListing = {
  id: string;
  price: number;
  publishedAt?: string;
  featured?: boolean;
  promotionExpiresAt?: string | null;
};

function seededIdRank(id: string, seed: number): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  // Son karıştırma, farklı ekran giriş anahtarlarının yalnızca sıralamayı
  // döndürmesini değil gerçekten farklı permütasyonlar üretmesini sağlar.
  hash = (hash ^ seed) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function seededOrder<T extends OrderableListing>(items: T[], seed: number): T[] {
  return [...items].sort((a, b) => seededIdRank(a.id, seed) - seededIdRank(b.id, seed) || a.id.localeCompare(b.id));
}

/**
 * Öne çıkan ilanları daima üstte tutar. Öne çıkan ve normal ilanları kendi
 * gruplarında ekran girişine ait anahtarla karıştırır. Aynı anahtar kullanıldığı
 * sürece yeni sayfalar eklense de her ilanın sırası kararlı ve tekrarsız kalır.
 */
export function orderListingFeed<T extends OrderableListing>(
  items: T[],
  sort: ListingFeedSortMode,
  now: number,
  feedSeed: number,
): T[] {
  if (sort === 'priceLow') return [...items].sort((a, b) => a.price - b.price);
  if (sort === 'priceHigh') return [...items].sort((a, b) => b.price - a.price);
  if (sort === 'newest') {
    return [...items].sort((a, b) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? ''));
  }

  const promoted: T[] = [];
  const regular: T[] = [];
  for (const item of items) {
    (isListingPromoted(item, now) ? promoted : regular).push(item);
  }
  return [...seededOrder(promoted, feedSeed ^ 0x9e3779b9), ...seededOrder(regular, feedSeed)];
}
