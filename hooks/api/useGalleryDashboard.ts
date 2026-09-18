import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcDayRefreshKey } from '@/hooks/useClockRefresh';

export function useGalleryDashboard() {
  // 7/30 günlük ciro pencereleri UTC gün sınırında kayar; refreshKey değişince sorgu
  // yeniden abone olur (query içi Date.now() reaktif değildir). Gün granülaritesi yeter.
  const refreshKey = useUtcDayRefreshKey();
  return useQuery(api.galleryDashboard.overview, { refreshKey });
}

export function useGalleryDashboardMutations() {
  const publishAnnouncement = useMutation(api.galleryDashboard.publishAnnouncement);
  const inviteVehicle = useMutation(api.galleryDeals.inviteVehicle);
  return { publishAnnouncement, inviteVehicle };
}

export function useRecordListingViewMutation() {
  return useMutation(api.galleryDashboard.recordListingView);
}
