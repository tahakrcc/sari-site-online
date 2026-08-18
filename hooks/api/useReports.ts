import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useOpenReports() {
  return useQuery(api.reports.openReports) ?? [];
}

export function useMyModerationReports() {
  const items = useQuery(api.reports.myReports);
  return { items: items ?? [], isLoading: items === undefined };
}

export function useDidReport(listingGameId?: string) {
  return useQuery(api.reports.didReport, listingGameId ? { listingGameId } : 'skip');
}

export function useDidReportContent(targetType: 'profile' | 'gallery', targetPlayerId?: string) {
  return useQuery(api.reports.didReportContent, targetPlayerId ? { targetType, targetPlayerId: targetPlayerId as any } : 'skip');
}

export function useReportMutations() {
  const submitReport = useMutation(api.reports.submit);
  const submitContentReport = useMutation(api.reports.submitContent);
  const markReportReviewed = useMutation(api.reports.markReviewed);
  return { submitReport, submitContentReport, markReportReviewed };
}
