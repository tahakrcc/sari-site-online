import { useQuery, useMutation, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function usePlayerReviews(playerId?: string) {
  return usePaginatedQuery(
    api.reviews.forPlayerPaged,
    playerId ? { playerId: playerId as any } : 'skip',
    { initialNumItems: 10 },
  ).results;
}

export function useMyGivenReviews() {
  return useQuery(api.reviews.myGivenTransactionIds) ?? [];
}

export function useMyReviewForTransaction(transactionId?: string) {
  return useQuery(
    api.reviews.mineForTransaction,
    transactionId ? { transactionId: transactionId as any } : 'skip',
  );
}

export function useReviewMutations() {
  const submitReview = useMutation(api.reviews.submitReview);
  const requestReview = useMutation(api.reviews.requestReview);
  const dismissReviewPrompt = useMutation(api.reviews.dismissPrompt);
  return { submitReview, requestReview, dismissReviewPrompt };
}
