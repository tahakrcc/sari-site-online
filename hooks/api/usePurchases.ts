import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function usePurchaseReadiness(listingGameId?: string) {
  return useQuery(api.purchases.readiness, listingGameId ? { listingGameId } : 'skip');
}

export function usePurchaseMutations() {
  const purchaseListing = useMutation(api.purchases.purchaseListing);
  return { purchaseListing };
}
