import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcWeekRefreshKey } from '@/hooks/useClockRefresh';

export function useWeeklyMissions() {
  const refreshKey = useUtcWeekRefreshKey();
  return useQuery(api.weeklyMissions.status, { refreshKey });
}

export function useClaimWeeklyMission() {
  return useMutation(api.weeklyMissions.claim);
}
