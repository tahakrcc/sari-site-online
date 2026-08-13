import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyReports() {
  return useQuery(api.inspections.myReports) ?? [];
}

export function useSharedReport(listingGameId?: string) {
  return useQuery(api.inspections.sharedForListing, listingGameId ? { listingGameId } : 'skip');
}

export function useInspectionMutations() {
  const runInspection = useMutation(api.inspections.runInspection);
  return { runInspection };
}
