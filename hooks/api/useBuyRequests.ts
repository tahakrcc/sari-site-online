import { useMutation, useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useBuyRequestsState() {
  const result = usePaginatedQuery(api.buyRequests.browsePaged, {}, { initialNumItems: 30 });
  return {
    items: result.results,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useActiveBuyRequest(requestId?: string) {
  return useQuery(api.buyRequests.getActive, requestId ? { requestId: requestId as any } : 'skip');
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
