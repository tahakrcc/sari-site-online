import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useMyClassifiedListings() {
  return useQuery(api.classifieds.mine) ?? [];
}

export function useClassifiedMutations() {
  const generateUploadUrl = useMutation(api.classifieds.generateUploadUrl);
  const updateClassifiedPrice = useMutation(api.classifieds.updatePrice);
  const removeClassified = useMutation(api.classifieds.remove);
  const promoteClassified = useMutation(api.classifieds.promote);
  return { generateUploadUrl, updateClassifiedPrice, removeClassified, promoteClassified };
}
