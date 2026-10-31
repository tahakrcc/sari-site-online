export type TradeRating = 1 | 2 | 3 | 4 | 5;

import type { ReviewTagId } from '../shared/reviewTags';
export type { ReviewTagId } from '../shared/reviewTags';

export type TradeReview = {
  id: string;
  transactionId: string;
  vehicleId: string;
  reviewerId: string;
  reviewerName: string;
  revieweeId: string;
  revieweeName: string;
  rating: TradeRating;
  tagIds: ReviewTagId[];
  createdAt: string;
};
