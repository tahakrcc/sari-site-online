import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useWeeklyMissions() {
  return useQuery(api.weeklyMissions.status);
}

export function useClaimWeeklyMission() {
  return useMutation(api.weeklyMissions.claim);
}
