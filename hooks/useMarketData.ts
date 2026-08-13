import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { Listing } from '@/types/market';
import { Vehicle } from '@/types/vehicle';

// Tüm veri artık Convex'ten canlı okunuyor. useQuery reaktiftir; başka bir
// oyuncu bir aracı satın aldığında/ilan verdiğinde liste otomatik güncellenir.

export function useAllListings(): Listing[] {
  const listings = useQuery(api.listings.listActive);
  return (listings ?? []) as unknown as Listing[];
}

export function useAllVehicles(): Vehicle[] {
  const vehicles = useQuery(api.vehicles.list);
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
