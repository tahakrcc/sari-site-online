import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useDailyReward() {
  return useQuery(api.dailyReward.status);
}

export function useClaimDailyReward() {
  return useMutation(api.dailyReward.claim);
}
