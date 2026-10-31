import { describe, expect, test } from 'vitest';

import { isLiveTransaction, offerDetailRoute, tradeDetailRoute } from './transactionDetail';

describe('İşlem Merkezi detay kimliği', () => {
  test('teklif satırı hem ilanı hem tıklanan teklif kimliğini taşır', () => {
    expect(offerDetailRoute({ id: 'offer-older', listingId: 'listing-1' })).toEqual({
      pathname: '/offer/[id]', params: { id: 'listing-1', offerId: 'offer-older' },
    });
  });

  test('takas satırı hem ilanı hem tıklanan takas kimliğini taşır', () => {
    expect(tradeDetailRoute({ id: 'trade-older', listingGameId: 'listing-1' })).toEqual({
      pathname: '/trade/[id]', params: { id: 'listing-1', tradeOfferId: 'trade-older' },
    });
  });

  test('sonuçlanan veya süresi geçen işlem yeni giriş formunu engellemez', () => {
    const now = Date.parse('2026-09-30T12:00:00.000Z');
    const future = '2026-10-01T12:00:00.000Z';
    const past = '2026-09-29T12:00:00.000Z';
    expect(isLiveTransaction('pending', future, now)).toBe(true);
    expect(isLiveTransaction('countered', future, now)).toBe(true);
    expect(isLiveTransaction('pending', past, now)).toBe(false);
    for (const status of ['rejected', 'cancelled', 'expired', 'accepted']) {
      expect(isLiveTransaction(status, future, now)).toBe(false);
    }
  });
});
