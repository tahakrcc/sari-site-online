import { useMutation, useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useBuyRequests() {
  return useQuery(api.buyRequests.browse, {}) ?? [];
}

export function useBuyRequestsState() {
  const requests = useQuery(api.buyRequests.browse, {});
  return { items: requests ?? [], isLoading: requests === undefined };
}

export function useMyBuyRequests() {
  const result = usePaginatedQuery(api.buyRequests.minePaged, {}, { initialNumItems: 30 });
  return { items: result.results, canLoadMore: result.status === 'CanLoadMore', loadMore: () => result.loadMore(30) };
}

export function useBuyRequestMutations() {
  const createBuyRequest = useMutation(api.buyRequests.create);
  const closeBuyRequest = useMutation(api.buyRequests.close);
  return { createBuyRequest, closeBuyRequest };
}
