import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';

export function usePurchaseReadiness(listingGameId?: string) {
  return useQuery(api.purchases.readiness, listingGameId ? { listingGameId } : 'skip');
}

export function usePurchaseMutations() {
  // Offline-korumalı: bağlantı yokken satın alma sunucuya gitmez, anında hata verir.
  const purchaseListing = useOnlineMutation(api.purchases.purchaseListing);
  return { purchaseListing };
}
