import { useMutation, useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcDayRefreshKey } from '@/hooks/useClockRefresh';

export function useGalleryDashboard(enabled = true) {
  // 7/30 günlük ciro pencereleri UTC gün sınırında kayar; refreshKey değişince sorgu
  // yeniden abone olur. Sunucu bu tarihten UTC takvim günü sınırlarını hesaplar.
  const refreshKey = useUtcDayRefreshKey();
  return useQuery(api.galleryDashboard.overview, enabled ? { refreshKey, includeCandidates: false } : "skip");
}

export function useGalleryDashboardMutations() {
  const publishAnnouncement = useMutation(api.galleryDashboard.publishAnnouncement);
  const inviteVehicle = useMutation(api.galleryDeals.inviteVehicle);
  return { publishAnnouncement, inviteVehicle };
}

export function useRecordListingViewMutation() {
  return useMutation(api.galleryDashboard.recordListingView);
}

export function useGalleryMatchCandidates(requestId?: import('@/convex/_generated/dataModel').Id<'buyRequests'>) {
  return usePaginatedQuery(api.galleryDashboard.candidatesPaged, requestId ? { requestId } : 'skip', { initialNumItems: 12 });
}
