import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcDayRefreshKey } from '@/hooks/useClockRefresh';

export function useAdPromotionStatus() {
  // Günlük hak (usedToday/remainingToday) UTC gün sınırında sıfırlanır; refreshDay
  // değişince sorgu yeniden abone olur (query içi Date.now() reaktif değildir).
  const refreshDay = useUtcDayRefreshKey();
  return useQuery(api.ads.status, { refreshDay });
}

export function useAdPromotionMutations() {
  return {
    createRewardIntent: useMutation(api.ads.createRewardIntent),
    usePackageRight: useMutation(api.ads.usePackageRight),
  };
}
