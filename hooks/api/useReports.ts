import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useOpenReports() {
  return useQuery(api.reports.openReports) ?? [];
}

export function useDidReport(listingGameId?: string) {
  return useQuery(api.reports.didReport, listingGameId ? { listingGameId } : 'skip');
}

export function useReportMutations() {
  const submitReport = useMutation(api.reports.submit);
  const markReportReviewed = useMutation(api.reports.markReviewed);
  return { submitReport, markReportReviewed };
}
