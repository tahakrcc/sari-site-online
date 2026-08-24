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

export function useReviewMutations() {
  const submitReview = useMutation(api.reviews.submitReview);
  return { submitReview };
}
