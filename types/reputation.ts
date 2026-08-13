export type TradeRating = 1 | 2 | 3 | 4 | 5;

export type ReviewTagId = 'reliable' | 'accurate_listing' | 'fast_transfer' | 'good_communication';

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
