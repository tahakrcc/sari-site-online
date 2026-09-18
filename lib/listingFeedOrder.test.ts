import { describe, expect, it } from 'vitest';

import { orderListingFeed } from './listingFeedOrder';

const now = Date.UTC(2026, 7, 27, 12);
const items = [
  { id: 'normal-a', price: 9_000_000, publishedAt: '2026-08-20T10:00:00.000Z' },
  { id: 'featured-a', price: 1_000_000, publishedAt: '2026-08-19T10:00:00.000Z', promotionExpiresAt: '2026-08-28T10:00:00.000Z' },
  { id: 'normal-b', price: 2_000_000, publishedAt: '2026-08-21T10:00:00.000Z' },
  { id: 'featured-b', price: 3_000_000, publishedAt: '2026-08-18T10:00:00.000Z', featured: true },
  { id: 'normal-c', price: 4_000_000, publishedAt: '2026-08-22T10:00:00.000Z' },
];

describe('orderListingFeed', () => {
  it('öne çıkanları karıştırsa da üstte tutar', () => {
    const ordered = orderListingFeed(items, 'recommended', now, 0);
    expect(new Set(ordered.slice(0, 2).map((item) => item.id))).toEqual(new Set(['featured-a', 'featured-b']));
  });

  it('farklı giriş anahtarlarıyla ilanları farklı ve tekrarsız sıralar', () => {
    const first = orderListingFeed(items, 'recommended', now, 12345);
    const second = orderListingFeed(items, 'recommended', now, 98765);
    expect(first.map((item) => item.id)).not.toEqual(second.map((item) => item.id));
    expect(new Set(first.map((item) => item.id))).toEqual(new Set(second.map((item) => item.id)));
  });

  it('aynı giriş anahtarı yeni sayfalar eklendiğinde mevcut ilan sırasını korur', () => {
    const seed = 481516;
    const firstPage = orderListingFeed(items.slice(0, 4), 'recommended', now, seed).map((item) => item.id);
    const moreLoaded = orderListingFeed(items, 'recommended', now, seed).map((item) => item.id);
    expect(moreLoaded.filter((id) => firstPage.includes(id))).toEqual(firstPage);
  });

  it('açık fiyat sıralaması seçilirse rotasyon uygulamaz', () => {
    expect(orderListingFeed(items, 'priceLow', now, 99).map((item) => item.price)).toEqual([
      1_000_000, 2_000_000, 3_000_000, 4_000_000, 9_000_000,
    ]);
    expect(orderListingFeed(items, 'priceHigh', now, 99).map((item) => item.price)).toEqual([
      9_000_000, 4_000_000, 3_000_000, 2_000_000, 1_000_000,
    ]);
  });
});
