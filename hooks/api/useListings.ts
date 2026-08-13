import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useMyListings() {
  return useQuery(api.listings.mine) ?? [];
}

export function usePromotionStatus() {
  return useQuery(api.promotions.mineToday);
}

export function useAnyListing(gameId?: string) {
  return useQuery(api.listings.getAny, gameId ? { gameId } : 'skip');
}

export function useListingMutations() {
  const createListing = useMutation(api.listings.create);
  const createRentalListing = useMutation(api.listings.rentVehicle);
  const updateListingPrice = useMutation(api.listings.updatePrice);
  const removeListing = useMutation(api.listings.remove);
  const promoteListing = useMutation(api.listings.promoteListing);
  const setInspectionShared = useMutation(api.listings.setInspectionShared);
  return {
    createListing,
    createRentalListing,
    updateListingPrice,
    removeListing,
    promoteListing,
    setInspectionShared,
  };
}
