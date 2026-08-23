import { useQuery, useMutation, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyReports() {
  return usePaginatedQuery(api.inspections.myReportsPaged, {}, { initialNumItems: 50 }).results;
}

export function useSharedReport(listingGameId?: string) {
  return useQuery(api.inspections.sharedForListing, listingGameId ? { listingGameId } : 'skip');
}

export function useInspectionMutations() {
  const runInspection = useMutation(api.inspections.runInspection);
  return { runInspection };
}
