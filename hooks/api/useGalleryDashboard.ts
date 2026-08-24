import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useGalleryDashboard() {
  return useQuery(api.galleryDashboard.overview, {});
}

export function useGalleryDashboardMutations() {
  const bulkManageListings = useMutation(api.galleryDashboard.bulkManageListings);
  const publishAnnouncement = useMutation(api.galleryDashboard.publishAnnouncement);
  const inviteVehicle = useMutation(api.galleryDeals.inviteVehicle);
  return { bulkManageListings, publishAnnouncement, inviteVehicle };
}

export function useRecordListingViewMutation() {
  return useMutation(api.galleryDashboard.recordListingView);
}
