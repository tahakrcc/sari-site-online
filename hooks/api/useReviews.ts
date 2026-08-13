import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function usePlayerReviews(playerId?: string) {
  return useQuery(api.reviews.forPlayer, playerId ? { playerId: playerId as any } : 'skip') ?? [];
}

export function useMyGivenReviews() {
  return useQuery(api.reviews.myGivenTransactionIds) ?? [];
}

export function useReviewMutations() {
  const submitReview = useMutation(api.reviews.submitReview);
  return { submitReview };
}
