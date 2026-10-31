import { useAction, useMutation, usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';

export function useMyListingsPaged(initialNumItems = 30) {
  const result = usePaginatedQuery(api.listings.minePaged, {}, { initialNumItems });
  return {
    items: result.results,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useMyActiveListingCounts() {
  return useQuery(api.listings.myActiveCounts);
}

// İlan yayın bedeli önizlemesi (ücretsiz kota + bu fiyattaki ilanın bedeli).
export function useListingFeePreview(price?: number, withGallery?: boolean) {
  return useQuery(api.listings.feePreview, {
    price: price && price > 0 ? price : undefined,
    withGallery,
  });
}

export function useAnyListing(gameId?: string) {
  return useQuery(api.listings.getAny, gameId ? { gameId } : 'skip');
}

export function useListingPriceContext(gameId?: string) {
  return useQuery(api.listings.priceContext, gameId ? { gameId } : 'skip');
}

export function useListingMutations() {
  // İlan ver/kapat/fiyat = ücret/varlık taşır → offline-korumalı (asılı kalmasın).
  const createListing = useOnlineMutation(api.listings.create);
  const generateUploadUrl = useOnlineMutation(api.listings.generateUploadUrl);
  const registerMediaUpload = useAction(api.imageProcessing.verifyListingImage);
  const updateListingPrice = useOnlineMutation(api.listings.updatePrice);
  const removeListing = useOnlineMutation(api.listings.remove);
  const setInspectionShared = useMutation(api.listings.setInspectionShared);
  return {
    createListing,
    generateUploadUrl,
    registerMediaUpload,
    updateListingPrice,
    removeListing,
    setInspectionShared,
  };
}
