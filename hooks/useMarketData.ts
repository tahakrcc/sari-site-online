import { useEffect, useMemo, useRef } from 'react';
import { useQuery, usePaginatedQuery, useConvexAuth } from 'convex/react';
import { usePlayerStore } from '@/store/player';
import { QuerySnapshot } from '@/lib/querySnapshot';
import { useLoadTiming } from '@/hooks/useLoadTiming';

import { api } from '@/convex/_generated/api';
import { BodyConditionMap, Listing, SellerVehicleDeclaration } from '@/types/market';
import { Vehicle } from '@/types/vehicle';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';
import { isListingPromoted } from '@/lib/promotion';
import { normalizeVehicleEventFeed } from '@/lib/vehicleEventFeed';

// Development-only compatibility while testing against an older deployed backend.
const legacyMarketApi = __DEV__ && process.env.EXPO_PUBLIC_LEGACY_MARKET_API === '1';
export type ListingSortMode = 'recommended' | 'newest' | 'priceLow' | 'priceHigh';
type ListingFilters = { minPrice?: number; maxPrice?: number; category?: string; brands?: string[]; models?: string[]; locationQuery?: string; sort?: ListingSortMode };

function useLegacyMarketListings(filters: ListingFilters = {}, enabled = true) {
  const page = usePaginatedQuery(
    api.listings.listActivePaged,
    legacyMarketApi && enabled ? filters : 'skip',
    { initialNumItems: 100 },
  );
  useEffect(() => {
    if (legacyMarketApi && page.status === 'CanLoadMore') page.loadMore(100);
  }, [page.status, page.loadMore]);
  return page;
}

// Tüm veri artık Convex'ten canlı okunuyor. useQuery reaktiftir; başka bir
// oyuncu bir aracı satın aldığında/ilan verdiğinde liste otomatik güncellenir.

export function useAllListings(): Listing[] {
  const listings = useQuery(api.listings.listActive, {});
  return (listings ?? []) as unknown as Listing[];
}

export function useAllListingsState() {
  const listings = useQuery(api.listings.listActive, {});
  return { items: (listings ?? []) as unknown as Listing[], isLoading: listings === undefined };
}

export function usePromotedListingsState(enabled = true) {
  const listings = useQuery(api.listings.listActivePromoted, legacyMarketApi || !enabled ? 'skip' : {});
  useLoadTiming('feed.promoted', listings === undefined, enabled && !legacyMarketApi);
  const legacy = useLegacyMarketListings({}, enabled);
  const lastItems = useRef<Listing[]>([]);
  if (legacyMarketApi) {
    return {
      items: (legacy.results as unknown as Listing[]).filter((listing) => isListingPromoted(listing)),
      isLoading: legacy.status === 'LoadingFirstPage',
    };
  }
  if (listings !== undefined) lastItems.current = listings as unknown as Listing[];
  return {
    items: listings === undefined ? lastItems.current : listings as unknown as Listing[],
    isLoading: enabled && listings === undefined,
  };
}

export function usePromotedListings(enabled = true): Listing[] {
  return usePromotedListingsState(enabled).items;
}

export function useRecommendedListings(seed: number, enabled = true) {
  const listings = useQuery(api.listings.listActiveRecommended, legacyMarketApi || !enabled ? 'skip' : { seed });
  useLoadTiming('feed.recommended', listings === undefined, enabled && !legacyMarketApi);
  const lastItems = useRef<Listing[]>([]);
  if (listings !== undefined) {
    lastItems.current = listings as unknown as Listing[];
  }
  return {
    // Yeni rastgele akış hazırlanırken mevcut listeyi koru. Böylece aşağı çekerek
    // yenilemede ilanlar boşalıp tekrar dolmaz; sonuç hazır olduğunda tek seferde değişir.
    items: listings === undefined ? lastItems.current : listings as unknown as Listing[],
    isLoading: enabled && !legacyMarketApi && listings === undefined,
  };
}

export function useScrapShowcaseListings(enabled = true): Listing[] {
  const listings = useQuery(api.listings.listActiveScrapShowcase, legacyMarketApi || !enabled ? 'skip' : {});
  const legacy = useLegacyMarketListings({ category: 'scrap' }, enabled);
  const lastItems = useRef<Listing[]>([]);
  if (listings !== undefined) lastItems.current = listings as unknown as Listing[];
  return legacyMarketApi
    ? (legacy.results as unknown as Listing[]).slice(0, 8)
    : listings === undefined ? lastItems.current : listings as unknown as Listing[];
}

export function useGlobalSearchListings(query: string, enabled = true) {
  const trimmed = query.trim();
  const listings = useQuery(api.listings.searchGlobal, enabled && trimmed ? { query: trimmed } : 'skip');
  return { items: (listings ?? []) as unknown as Listing[], isLoading: enabled && Boolean(trimmed) && listings === undefined };
}

// Aktif ilanların toplam sayısı (başlık sayacı için).
export function useActiveListingsCount(enabled = true) {
  return useQuery(api.listings.activeCount, enabled ? {} : 'skip');
}

export function useFilteredListingsCount(
  filters: ListingFilters = {},
  enabled = true,
) {
  const count = useQuery(api.listings.activeFilteredCount, legacyMarketApi || !enabled ? 'skip' : filters);
  const legacy = useLegacyMarketListings(filters);
  if (!enabled) return undefined;
  return legacyMarketApi ? (legacy.status === 'Exhausted' ? legacy.results.length : undefined) : count;
}

// Sonsuz kaydırmalı aktif ilan akışı (ölçek: sayfa sayfa yükler, 250 sınırı yok).
export function usePaginatedListings(
  filters: ListingFilters = {},
  initialNumItems = 25,
  enabled = true,
) {
  const playerId = usePlayerStore((state) => state.player.id);
  const { isAuthenticated } = useConvexAuth();
  const cache = useRef(new QuerySnapshot<Listing[]>());
  cache.current.selectScope(isAuthenticated ? playerId : '');
  const key = JSON.stringify(filters);
  const { results, status, loadMore } = usePaginatedQuery(
    api.listings.listActivePaged,
    enabled ? filters : 'skip',
    { initialNumItems },
  );
  const loading = status === 'LoadingFirstPage';
  if (enabled && isAuthenticated && !loading) cache.current.set(key, results as unknown as Listing[]);
  const items = loading || !enabled
    ? (isAuthenticated ? cache.current.get(key) ?? [] : [])
    : results as unknown as Listing[];
  useLoadTiming('listings.first-page', loading, enabled);
  return {
    items,
    status,
    loadMore,
    isLoadingFirst: status === 'LoadingFirstPage',
    canLoadMore: status === 'CanLoadMore',
    isLoadingMore: status === 'LoadingMore',
  };
}

export function useSellerListingsPaged(sellerId: string, brand?: string, collection?: string, initialNumItems = 20) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.listings.listBySellerPaged,
    { sellerId, brand, collection },
    { initialNumItems },
  );
  return {
    items: results as unknown as Listing[],
    status,
    loadMore,
    isLoadingFirst: status === 'LoadingFirstPage',
    canLoadMore: status === 'CanLoadMore',
    isLoadingMore: status === 'LoadingMore',
  };
}

export function useSellerBrands(sellerId: string) {
  const brands = useQuery(api.listings.sellerBrands, { sellerId });
  return brands ?? [];
}

export function useSellerActiveListingCount(sellerId: string | undefined, brand?: string, collection?: string) {
  return useQuery(
    api.listings.sellerActiveCount,
    sellerId ? { sellerId, brand, collection } : 'skip',
  );
}

export function useVehiclesByIds(gameIds: string[]): Vehicle[] {
  const ids = gameIds.slice(0, MAX_SHOWCASE_VEHICLES);
  const vehicles = useQuery(api.vehicles.byGameIds, { gameIds: ids });
  return (vehicles ?? []) as unknown as Vehicle[];
}

export function useVehiclesByIdsBatch(gameIds: string[]): Vehicle[] {
  const ids = [...new Set(gameIds)].slice(0, 100);
  const vehicles = useQuery(api.vehicles.byGameIdsBatch, { gameIds: ids });
  return (vehicles ?? []) as unknown as Vehicle[];
}

// Koleksiyon ekranı: nadir/özel/tekil araçlar sunucuda indeksle filtrelenir.
export function useCollectibleVehicles(): Vehicle[] {
  const vehicles = useQuery(api.vehicles.collectibles);
  return (vehicles ?? []) as unknown as Vehicle[];
}

export function useListingById(id?: string): Listing | undefined {
  const listing = useQuery(api.listings.get, id ? { gameId: id } : 'skip');
  return (listing ?? undefined) as unknown as Listing | undefined;
}

// Ham durum: undefined = yükleniyor, null = aktif ilan yok, aksi halde ilan.
// İlan detayında yükleniyor/bulunamadı ayrımı ve getAny kapısı için kullanılır.
export function useListingByIdRaw(id?: string): Listing | null | undefined {
  return useQuery(api.listings.get, id ? { gameId: id } : 'skip') as unknown as Listing | null | undefined;
}

export function useVehicleById(id?: string): Vehicle | undefined {
  const vehicle = useQuery(api.vehicles.get, id ? { gameId: id } : 'skip');
  return (vehicle ?? undefined) as unknown as Vehicle | undefined;
}

export function useVehicleEvents(id?: string) {
  return usePaginatedQuery(
    api.vehicles.eventsPaged,
    id ? { vehicleGameId: id } : 'skip',
    { initialNumItems: 100 },
  ).results;
}

export function useMyVehiclesPaged(searchQuery?: string, initialNumItems = 20) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.vehicles.minePaged,
    { query: searchQuery || undefined },
    { initialNumItems },
  );
  return {
    items: results as unknown as Vehicle[],
    status,
    loadMore,
    isLoadingFirst: status === 'LoadingFirstPage',
    canLoadMore: status === 'CanLoadMore',
    isLoadingMore: status === 'LoadingMore',
  };
}

export function useGallerySaleCandidatesPaged(searchQuery?: string, buyRequestId?: string, initialNumItems = 40) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.vehicles.mineGallerySaleCandidatesPaged,
    { query: searchQuery || undefined, buyRequestId: buyRequestId as any },
    { initialNumItems },
  );
  return {
    items: results as unknown as Vehicle[],
    status,
    loadMore,
    isLoadingFirst: status === 'LoadingFirstPage',
    canLoadMore: status === 'CanLoadMore',
    isLoadingMore: status === 'LoadingMore',
    refresh: () => {
      if (status === 'CanLoadMore') loadMore(initialNumItems);
    },
  };
}

export function useMySpecialVehicles(): Vehicle[] {
  const vehicles = useQuery(api.vehicles.mySpecialVehicles);
  return (vehicles ?? []) as unknown as Vehicle[];
}

export function useMyVehicleDeclarationDefaults(vehicleGameId?: string) {
  const declaration = useQuery(api.vehicles.myDeclarationDefaults, vehicleGameId ? { gameId: vehicleGameId } : 'skip');
  return (declaration ?? undefined) as unknown as (SellerVehicleDeclaration & {
    vehicleGameId: string;
    repairCost: number;
    damageClass: 'none' | 'light' | 'medium' | 'heavy' | 'total_loss';
    repairSuccessChance: number;
    repairAttemptFailed: boolean;
  }) | undefined;
}

export function useMyVehicleEvents() {
  const result = usePaginatedQuery(api.vehicles.myVehicleEventsPaged, {}, { initialNumItems: 10 });
  return {
    items: useMemo(() => normalizeVehicleEventFeed(result.results), [result.results]),
    isLoadingFirst: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => {
      if (result.status === 'CanLoadMore') result.loadMore(10);
    },
  };
}

export function useMyGarageConditions(vehicleGameIds: string[]) {
  return useQuery(api.vehicles.myGarageConditionsForVehicles, { vehicleGameIds: vehicleGameIds.slice(0, 50) }) ?? [];
}

// Tam marka/model kırılımı yalnız gerektiğinde (ör. filtre ekranı açıkken)
// çalışsın diye `enabled` ile kapatılabilir; kapalıyken sorgu hiç gönderilmez.
export function useMarketAggregations(enabled: boolean = true) {
  const aggregations = usePaginatedQuery(
    api.listings.marketAggregationsPaged,
    enabled ? {} : 'skip',
    { initialNumItems: 100 },
  );
  useEffect(() => {
    if (enabled && aggregations.status === 'CanLoadMore') aggregations.loadMore(100);
  }, [enabled, aggregations.status, aggregations.loadMore]);
  return aggregations.results;
}

// Ana sayfa için ucuz kategori özeti: marka/model satırlarını taramadan yalnız
// kategori başına sayaçları okur.
export function useMarketCategorySummary(enabled = true) {
  return useQuery(api.listings.marketCategorySummary, enabled ? {} : 'skip') ?? { total: 0, categories: [] };
}
