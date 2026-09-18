import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useIstanbulDayRefreshKey } from '@/hooks/useClockRefresh';

export function useDailyWheel() {
  const refreshDay = useIstanbulDayRefreshKey();
  return useQuery(api.dailyWheel.status, { refreshDay });
}

export function useSpinDailyWheel() {
  return useMutation(api.dailyWheel.spin);
}
