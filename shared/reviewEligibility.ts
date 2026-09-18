const REVIEWABLE_SOURCES = new Set([
  'listing',
  'offer',
  'direct',
  'consignment',
]);

type ReviewableTransaction = {
  buyerId: string;
  buyerType: 'player' | 'system';
  sellerId: string;
  sellerType: 'player' | 'system';
  source: string;
};

export function canBuyerReviewSeller(
  transaction: ReviewableTransaction,
  playerId: string,
) {
  return (
    transaction.buyerType === 'player' &&
    transaction.buyerId === playerId &&
    transaction.sellerType === 'player' &&
    transaction.sellerId !== playerId &&
    REVIEWABLE_SOURCES.has(transaction.source)
  );
}

export function canSellerRequestReview(
  transaction: ReviewableTransaction,
  playerId: string,
) {
  return (
    transaction.sellerType === 'player' &&
    transaction.sellerId === playerId &&
    transaction.buyerType === 'player' &&
    transaction.buyerId !== playerId &&
    REVIEWABLE_SOURCES.has(transaction.source)
  );
}
