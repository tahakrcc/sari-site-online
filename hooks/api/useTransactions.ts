import { usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyTransactions() {
  const buyer = usePaginatedQuery(api.transactions.mineAsBuyerPaged, {}, { initialNumItems: 40 });
  const seller = usePaginatedQuery(api.transactions.mineAsSellerPaged, {}, { initialNumItems: 40 });
  return {
    items: [...buyer.results, ...seller.results].sort((a, b) => b.completedAt - a.completedAt),
    canLoadMore: buyer.status === 'CanLoadMore' || seller.status === 'CanLoadMore',
    loadMore: () => {
      if (buyer.status === 'CanLoadMore') buyer.loadMore(40);
      if (seller.status === 'CanLoadMore') seller.loadMore(40);
    },
  };
}

export function useMyTransaction(transactionId?: string) {
  return useQuery(api.transactions.getMine, transactionId ? { transactionId: transactionId as any } : 'skip');
}

export function useMyPurchaseForListing(listingGameId?: string) {
  return useQuery(api.transactions.mineForListing, listingGameId ? { listingGameId } : 'skip');
}
