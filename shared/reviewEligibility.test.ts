import { describe, expect, it } from 'vitest';

import { canBuyerReviewSeller, canSellerRequestReview } from './reviewEligibility';

const transaction = {
  buyerId: 'buyer',
  buyerType: 'player' as const,
  sellerId: 'seller',
  sellerType: 'player' as const,
  source: 'listing',
};

describe('değerlendirme uygunluğu', () => {
  it('normal ilan, teklif, doğrudan satış ve konsinye işlemlerini açar', () => {
    for (const source of ['listing', 'offer', 'direct', 'consignment']) {
      expect(canBuyerReviewSeller({ ...transaction, source }, 'buyer')).toBe(true);
      expect(canSellerRequestReview({ ...transaction, source }, 'seller')).toBe(true);
    }
  });

  it('sistem, takas, hurdalık ve kendi kendine işlemleri kapatır', () => {
    expect(canBuyerReviewSeller({ ...transaction, sellerType: 'system' }, 'buyer')).toBe(false);
    expect(canBuyerReviewSeller({ ...transaction, source: 'trade' }, 'buyer')).toBe(false);
    expect(canBuyerReviewSeller({ ...transaction, source: 'scrap' }, 'buyer')).toBe(false);
    expect(canBuyerReviewSeller({ ...transaction, sellerId: 'buyer' }, 'buyer')).toBe(false);
  });
});
