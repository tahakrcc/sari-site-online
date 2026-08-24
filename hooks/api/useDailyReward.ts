import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcDayRefreshKey } from '@/hooks/useClockRefresh';

export function useDailyReward() {
  const refreshKey = useUtcDayRefreshKey();
  return useQuery(api.dailyReward.status, { refreshKey });
}

export function useClaimDailyReward() {
  return useMutation(api.dailyReward.claim);
}
