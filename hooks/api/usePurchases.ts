import { useMutation } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function usePurchaseMutations() {
  const purchaseListing = useMutation(api.purchases.purchaseListing);
  return { purchaseListing };
}
