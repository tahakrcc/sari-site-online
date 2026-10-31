import { useQuery, useMutation, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useMinuteNow } from '@/hooks/useClockRefresh';

export function useMyReports() {
  const now = useMinuteNow();
  const reports = usePaginatedQuery(api.inspections.myReportsPaged, {}, { initialNumItems: 50 }).results;
  return reports.map((report) => ({ ...report, isExpired: now >= report.expiresAt }));
}

export function useSharedReport(listingGameId?: string) {
  const now = useMinuteNow();
  return useQuery(api.inspections.sharedForListing, listingGameId ? { listingGameId, now } : 'skip');
}

// Tek ilanın ekspertiz raporu — tüm rapor listesini indirmeden hedefli okur.
// Yüklenirken undefined, rapor yoksa null döner.
export function useMyInspectionForListing(listingGameId?: string) {
  const now = useMinuteNow();
  const report = useQuery(api.inspections.myInspectionForListing, listingGameId ? { listingGameId } : 'skip');
  if (report === undefined) return undefined;
  if (report === null) return null;
  return { ...report, isExpired: now >= report.expiresAt };
}

export function useMyPendingInspectionForListing(listingGameId?: string) {
  return useQuery(api.inspections.myPendingForListing, listingGameId ? { listingGameId } : 'skip');
}

export function useInspectionPermission(listingGameId?: string, buyerId?: Id<'players'>) {
  return useQuery(api.inspections.permissionForListing,
    listingGameId ? { listingGameId, ...(buyerId ? { buyerId } : {}) } : 'skip');
}

export function usePendingInspectionRequests(buyerId?: Id<'players'>) {
  return useQuery(api.inspections.pendingForConversation, buyerId ? { buyerId } : 'skip');
}

export function useInspectionMutations() {
  const beginInspection = useMutation(api.inspections.beginInspection);
  const runInspection = useMutation(api.inspections.runInspection);
  return { beginInspection, runInspection };
}
