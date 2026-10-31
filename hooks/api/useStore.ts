import { useAction, useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useStorePurchaseContext() {
  return useMutation(api.store.purchaseContext);
}

export function useVerifyStorePurchase() {
  return useAction(api.storeVerification.verifyAndGrantPurchase);
}

export function useStoreHistory() {
  return useQuery(api.store.history, { previewOnly: true }) ?? [];
}
