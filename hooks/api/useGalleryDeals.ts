import { usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';

export function useIncomingGalleryDeals() {
  const result = usePaginatedQuery(api.galleryDeals.incomingPaged, {}, { initialNumItems: 30 });
  return { items: result.results, canLoadMore: result.status === 'CanLoadMore', loadMore: () => result.loadMore(30) };
}

export function useMyGalleryDeals() {
  const result = usePaginatedQuery(api.galleryDeals.minePaged, {}, { initialNumItems: 30 });
  return {
    items: result.results,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useGalleryDeal(dealId?: string) {
  return useQuery(api.galleryDeals.byId, dealId ? { dealId: dealId as any } : 'skip');
}

export function useGalleryDealMutations() {
  const requestToGallery = useOnlineMutation(api.galleryDeals.requestToGallery);
  const respondToGalleryDeal = useOnlineMutation(api.galleryDeals.respond);
  const resendExpiredConsignment = useOnlineMutation(api.galleryDeals.resendExpiredConsignment);
  return { requestToGallery, respondToGalleryDeal, resendExpiredConsignment };
}
