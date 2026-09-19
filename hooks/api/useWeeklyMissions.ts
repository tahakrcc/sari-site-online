import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useMinuteNow } from '@/hooks/useClockRefresh';

export function useWeeklyMissions(enabled = true) {
  const refreshKey = useMinuteNow();
  return useQuery(api.weeklyMissions.status, enabled ? { refreshKey } : 'skip');
}

export function useClaimWeeklyMission() {
  return useMutation(api.weeklyMissions.claim);
}
