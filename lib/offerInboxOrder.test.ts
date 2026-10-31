import { describe, expect, test } from 'vitest';
import { offerInboxGroup, orderedOfferInbox, stableOfferPrefix } from './offerInboxOrder';

const offer = (id: string, time: number) => ({ id, updatedAt: new Date(time * 1000).toISOString() });

describe('Teklif sırası', () => {
  test('30 üzeri kayıtta diğer imleçten gelen eski sayfa mevcut satırların arasına girmez', () => {
    const buyer = Array.from({ length: 35 }, (_, i) => offer(`buyer-${i}`, 200 - i * 2));
    const seller = Array.from({ length: 35 }, (_, i) => offer(`seller-${i}`, 199 - i * 2));
    const first = stableOfferPrefix([
      { items: buyer.slice(0, 12), hasMore: true },
      { items: seller.slice(0, 12), hasMore: true },
    ]);
    const next = stableOfferPrefix([
      { items: buyer.slice(0, 24), hasMore: true },
      { items: seller.slice(0, 24), hasMore: true },
    ]);
    const complete = stableOfferPrefix([
      { items: buyer, hasMore: false },
      { items: seller, hasMore: false },
    ]);
    expect(first.length).toBeGreaterThan(0);
    expect(next.slice(0, first.length)).toEqual(first);
    expect(complete.slice(0, next.length)).toEqual(next);
    expect(complete).toHaveLength(70);
  });

  test('yeni teklif yalnızca listenin başına gelir; sonuçlananlar kabul edilenlerden önce kalır', () => {
    const old = stableOfferPrefix([{ items: [offer('old', 100)], hasMore: false }]);
    const incoming = stableOfferPrefix([{ items: [offer('new', 110), offer('old', 100)], hasMore: false }]);
    expect(incoming.slice(1)).toEqual(old);
    expect(['pending', 'countered', 'rejected', 'cancelled', 'expired', 'accepted'].map(offerInboxGroup))
      .toEqual(['active', 'active', 'resolved', 'resolved', 'resolved', 'accepted']);
    const ordered = orderedOfferInbox(
      [{ items: [offer('active', 10)], hasMore: false }],
      [{ items: [offer('resolved', 30)], hasMore: false }],
      [{ items: [offer('accepted', 50)], hasMore: false }],
      true, true,
    );
    expect(ordered.map((item) => item.id)).toEqual(['active', 'resolved', 'accepted']);
  });
});
