import { isListingPromoted } from './promotion';

export type ListingFeedSortMode = 'recommended' | 'newest' | 'oldest' | 'priceLow' | 'priceHigh';

export function allowedListingSort(sort: ListingFeedSortMode, canViewOldest: boolean): ListingFeedSortMode {
  return sort === 'oldest' && !canViewOldest ? 'recommended' : sort;
}

type OrderableListing = {
  id: string;
  price: number;
  brand?: string;
  model?: string;
  publishedAt?: string;
  featured?: boolean;
  promotionExpiresAt?: string | null;
};

function spreadSystemModels<T extends OrderableListing>(items: T[], now: number): T[] {
  const spread = (group: T[]) => {
    const buckets = new Map<string, T[]>();
    for (const item of group) {
      const key = `${item.brand ?? ''}:${item.model ?? item.id}`;
      const bucket = buckets.get(key) ?? [];
      bucket.push(item);
      buckets.set(key, bucket);
    }
    const result: T[] = [];
    while (result.length < group.length) {
      for (const bucket of buckets.values()) {
        const item = bucket.shift();
        if (item) result.push(item);
      }
    }
    return result;
  };
  const promoted = items.filter((item) => isListingPromoted(item, now));
  const regular = items.filter((item) => !isListingPromoted(item, now));
  return [...spread(promoted), ...spread(regular)];
}

/** Oyuncu ilanları ilk ekranda görünür; kalan havuzda sistem 3:1 araya girer. */
export function mixRecommendedListings<T extends OrderableListing & { sellerType?: 'player' | 'system' }>(
  items: T[], now: number, seed: number, hasMorePlayers = false,
): T[] {
  const players = orderListingFeed(items.filter((item) => item.sellerType === 'player'), 'recommended', now, seed);
  const systems = spreadSystemModels(orderListingFeed(items.filter((item) => item.sellerType !== 'player'), 'recommended', now, seed), now);
  const mixed: T[] = players.splice(0, 6);
  while (players.length || systems.length) {
    for (let index = 0; index < 3 && players.length; index += 1) mixed.push(players.shift()!);
    if (systems.length) mixed.push(systems.shift()!);
    if (!players.length && systems.length) {
      if (hasMorePlayers && mixed.some((item) => item.sellerType === 'player')) break;
      mixed.push(...systems.splice(0));
    }
  }
  return mixed;
}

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
 * sürece göreli sıralama sabittir. Sayfalama sırasında ekran konumunu korumak
 * için yeni sıralama appendListingFeed ile mevcut listenin sonuna eklenir.
 */
export function orderListingFeed<T extends OrderableListing>(
  items: T[],
  sort: ListingFeedSortMode,
  now: number,
  feedSeed: number,
): T[] {
  if (sort === 'priceLow') return [...items].sort((a, b) => a.price - b.price);
  if (sort === 'priceHigh') return [...items].sort((a, b) => b.price - a.price);
  if (sort === 'oldest') {
    return [...items].sort((a, b) => Date.parse(a.publishedAt ?? '') - Date.parse(b.publishedAt ?? ''));
  }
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

/** Keep already displayed rows in place while appending newly discovered rows.
 * Values remain live and removed listings disappear; a new view/refresh starts
 * from the freshly ranked order instead of carrying the old order forward.
 */
export function appendListingFeed<T extends { id: string }>(previous: T[], incoming: T[]): T[] {
  const remaining = new Map(incoming.map((item) => [item.id, item]));
  const result: T[] = [];
  for (const item of previous) {
    const current = remaining.get(item.id);
    if (current) {
      result.push(current);
      remaining.delete(item.id);
    }
  }
  return [...result, ...remaining.values()];
}

export function reconcileRecommendedListingFeed<T extends { id: string }>(previous: T[], incoming: T[], readerAtTop: boolean): T[] {
  return readerAtTop ? incoming : appendListingFeed(previous, incoming);
}
