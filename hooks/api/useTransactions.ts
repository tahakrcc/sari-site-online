import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyTransactions() {
  return useQuery(api.transactions.mine) ?? [];
}
