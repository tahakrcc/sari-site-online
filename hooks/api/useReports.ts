import { useMutation, useQuery, usePaginatedQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useOpenReports() {
  return useQuery(api.reports.openReports) ?? [];
}

export function useMyModerationReports() {
  const listing = usePaginatedQuery(api.reports.myListingReportsPaged, {}, { initialNumItems: 20 });
  const content = usePaginatedQuery(api.reports.myContentReportsPaged, {}, { initialNumItems: 20 });
  return {
    items: [...listing.results, ...content.results].sort((a, b) => b.createdAt - a.createdAt),
    isLoading: listing.status === 'LoadingFirstPage' || content.status === 'LoadingFirstPage',
    canLoadMore: listing.status === 'CanLoadMore' || content.status === 'CanLoadMore',
    loadMore: () => {
      if (listing.status === 'CanLoadMore') listing.loadMore(20);
      if (content.status === 'CanLoadMore') content.loadMore(20);
    },
  };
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
  const markListingReportReviewed = useMutation(api.reports.markListingReviewed);
  const markContentReportReviewed = useMutation(api.reports.markContentReviewed);
  return { submitReport, submitContentReport, markListingReportReviewed, markContentReportReviewed };
}
