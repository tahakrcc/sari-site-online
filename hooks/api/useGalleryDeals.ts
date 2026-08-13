import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useIncomingGalleryDeals() {
  return useQuery(api.galleryDeals.incoming) ?? [];
}

export function useMyGalleryDeals() {
  return useQuery(api.galleryDeals.mine) ?? [];
}

export function useGalleryDealMutations() {
  const requestToGallery = useMutation(api.galleryDeals.requestToGallery);
  const respondToGalleryDeal = useMutation(api.galleryDeals.respond);
  return { requestToGallery, respondToGalleryDeal };
}
