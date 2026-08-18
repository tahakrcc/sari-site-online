import { useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { BodyConditionMap, Listing, SellerVehicleDeclaration } from '@/types/market';
import { Vehicle } from '@/types/vehicle';

// Tüm veri artık Convex'ten canlı okunuyor. useQuery reaktiftir; başka bir
// oyuncu bir aracı satın aldığında/ilan verdiğinde liste otomatik güncellenir.

export function useAllListings(): Listing[] {
  const listings = useQuery(api.listings.listActive);
  return (listings ?? []) as unknown as Listing[];
}

export function useAllListingsState() {
  const listings = useQuery(api.listings.listActive);
  return { items: (listings ?? []) as unknown as Listing[], isLoading: listings === undefined };
}

// Aktif ilanların toplam sayısı (başlık sayacı için).
export function useActiveListingsCount() {
  return useQuery(api.listings.activeCount);
}

// Sonsuz kaydırmalı aktif ilan akışı (ölçek: sayfa sayfa yükler, 250 sınırı yok).
export function usePaginatedListings(initialNumItems = 25) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.listings.listActivePaged,
    {},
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

export function useAllVehicles(): Vehicle[] {
  const vehicles = useQuery(api.vehicles.list);
  return (vehicles ?? []) as unknown as Vehicle[];
}

export function useAllVehiclesState() {
  const vehicles = useQuery(api.vehicles.list);
  return { items: (vehicles ?? []) as unknown as Vehicle[], isLoading: vehicles === undefined };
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

export function useMyVehicles(): Vehicle[] {
  const vehicles = useQuery(api.vehicles.mine);
  return (vehicles ?? []) as unknown as Vehicle[];
}

export function useMyVehicleDeclarationDefaults(gameId?: string) {
  const defaults = useQuery(api.vehicles.myDeclarationDefaults, gameId ? { gameId } : 'skip');
  return defaults as
    | {
        vehicleGameId: string;
        bodyParts: BodyConditionMap;
        damageRecordClaim: number;
        airbagClaim: SellerVehicleDeclaration['airbagClaim'];
      }
    | undefined;
}
