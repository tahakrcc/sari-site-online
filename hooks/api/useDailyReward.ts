import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcDayRefreshKey } from '@/hooks/useClockRefresh';

export function useDailyReward(enabled = true) {
  const refreshKey = useUtcDayRefreshKey();
  return useQuery(api.dailyReward.status, enabled ? { refreshKey } : 'skip');
}

export function useClaimDailyReward() {
  return useMutation(api.dailyReward.claim);
}
