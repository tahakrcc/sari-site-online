import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useBuyRequests() {
  return useQuery(api.buyRequests.browse) ?? [];
}

export function useBuyRequestsState() {
  const requests = useQuery(api.buyRequests.browse);
  return { items: requests ?? [], isLoading: requests === undefined };
}

export function useMyBuyRequests() {
  return useQuery(api.buyRequests.mine) ?? [];
}

export function useBuyRequestMutations() {
  const createBuyRequest = useMutation(api.buyRequests.create);
  const closeBuyRequest = useMutation(api.buyRequests.close);
  return { createBuyRequest, closeBuyRequest };
}
