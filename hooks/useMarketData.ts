import { useEffect } from 'react';
import { useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { BodyConditionMap, Listing, SellerVehicleDeclaration } from '@/types/market';
import { Vehicle } from '@/types/vehicle';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';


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

export function useGlobalSearchListings(query: string) {
  const listings = useQuery(api.listings.searchGlobal, { query });
  return { items: (listings ?? []) as unknown as Listing[], isLoading: listings === undefined };
}

// Aktif ilanların toplam sayısı (başlık sayacı için).
export function useActiveListingsCount() {
  return useQuery(api.listings.activeCount);
}

// Sonsuz kaydırmalı aktif ilan akışı (ölçek: sayfa sayfa yükler, 250 sınırı yok).
export function usePaginatedListings(
  filters: { minPrice?: number; maxPrice?: number; category?: string; brands?: string[]; models?: string[] } = {},
  initialNumItems = 25
) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.listings.listActivePaged,
    filters,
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
    items: result.results,
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(10),
  };
}

export function useMyGarageConditions(vehicleGameIds: string[]) {
  return useQuery(api.vehicles.myGarageConditionsForVehicles, { vehicleGameIds: vehicleGameIds.slice(0, 50) }) ?? [];
}

export function useMarketAggregations() {
  const aggregations = usePaginatedQuery(api.listings.marketAggregationsPaged, {}, { initialNumItems: 100 });
  useEffect(() => {
    if (aggregations.status === 'CanLoadMore') aggregations.loadMore(100);
  }, [aggregations.status, aggregations.loadMore]);
  return aggregations.results;
}
