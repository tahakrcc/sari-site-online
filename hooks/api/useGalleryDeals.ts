import { useMutation, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useIncomingGalleryDeals() {
  const result = usePaginatedQuery(api.galleryDeals.incomingPaged, {}, { initialNumItems: 30 });
  return { items: result.results, canLoadMore: result.status === 'CanLoadMore', loadMore: () => result.loadMore(30) };
}

export function useMyGalleryDeals() {
  const result = usePaginatedQuery(api.galleryDeals.minePaged, {}, { initialNumItems: 30 });
  return { items: result.results, canLoadMore: result.status === 'CanLoadMore', loadMore: () => result.loadMore(30) };
}

export function useGalleryDealMutations() {
  const requestToGallery = useMutation(api.galleryDeals.requestToGallery);
  const respondToGalleryDeal = useMutation(api.galleryDeals.respond);
  return { requestToGallery, respondToGalleryDeal };
}
