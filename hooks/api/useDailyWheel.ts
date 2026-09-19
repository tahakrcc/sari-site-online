import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useIstanbulDayRefreshKey } from '@/hooks/useClockRefresh';

export function useDailyWheel(enabled = true) {
  const refreshDay = useIstanbulDayRefreshKey();
  return useQuery(api.dailyWheel.status, enabled ? { refreshDay } : 'skip');
}

export function useSpinDailyWheel() {
  return useMutation(api.dailyWheel.spin);
}
