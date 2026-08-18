import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useMyListings() {
  return useQuery(api.listings.mine) ?? [];
}

// İlan yayın bedeli önizlemesi (ücretsiz kota + bu fiyattaki ilanın bedeli).
export function useListingFeePreview(price?: number) {
  return useQuery(api.listings.feePreview, { price: price && price > 0 ? price : undefined });
}

export function usePromotionStatus() {
  return useQuery(api.promotions.mineToday);
}

export function useAnyListing(gameId?: string) {
  return useQuery(api.listings.getAny, gameId ? { gameId } : 'skip');
}

export function useListingMutations() {
  const createListing = useMutation(api.listings.create);
  const generateUploadUrl = useMutation(api.listings.generateUploadUrl);
  const updateListingPrice = useMutation(api.listings.updatePrice);
  const removeListing = useMutation(api.listings.remove);
  const promoteListing = useMutation(api.listings.promoteListing);
  const setInspectionShared = useMutation(api.listings.setInspectionShared);
  return {
    createListing,
    generateUploadUrl,
    updateListingPrice,
    removeListing,
    promoteListing,
    setInspectionShared,
  };
}
