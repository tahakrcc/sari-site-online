import { describe, expect, it } from 'vitest';

import { allowedListingSort, appendListingFeed, mixRecommendedListings, orderListingFeed, reconcileRecommendedListingFeed } from './listingFeedOrder';

const now = Date.UTC(2026, 7, 27, 12);
const items = [
  { id: 'normal-a', price: 9_000_000, publishedAt: '2026-08-20T10:00:00.000Z' },
  { id: 'featured-a', price: 1_000_000, publishedAt: '2026-08-19T10:00:00.000Z', promotionExpiresAt: '2026-08-28T10:00:00.000Z' },
  { id: 'normal-b', price: 2_000_000, publishedAt: '2026-08-21T10:00:00.000Z' },
  { id: 'featured-b', price: 3_000_000, publishedAt: '2026-08-18T10:00:00.000Z', featured: true },
  { id: 'normal-c', price: 4_000_000, publishedAt: '2026-08-22T10:00:00.000Z' },
];

describe('orderListingFeed', () => {
  it('ilk oyuncu ilanlarını öne alır, sistem ilanlarını 3:1 aralara koyar', () => {
    const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, price: i, sellerType: 'player' as const }));
    const systems = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, price: i, sellerType: 'system' as const }));
    const ordered = mixRecommendedListings([...systems, ...players], now, 12, true);
    expect(ordered.slice(0, 6).every((item) => item.sellerType === 'player')).toBe(true);
    expect(ordered.slice(6, 10).map((item) => item.sellerType)).toEqual(['player', 'player', 'player', 'system']);
    expect(ordered.filter((item) => item.sellerType === 'system')).toHaveLength(2);
    expect(new Set(ordered.map((item) => item.id)).size).toBe(ordered.length);
  });
  it('toplu eklenen sistem modelini diğer modellerin arasına dağıtır', () => {
    const systems = [
      ...Array.from({ length: 8 }, (_, index) => ({ id: `tovas-${index}`, price: 1, sellerType: 'system' as const, brand: 'Tovas', model: 'Tovas' })),
      { id: 'auron', price: 1, sellerType: 'system' as const, brand: 'Auron', model: 'A5' },
      { id: 'moto', price: 1, sellerType: 'system' as const, brand: 'Moto', model: 'X' },
    ];
    const ordered = mixRecommendedListings(systems, now, 12);
    expect(ordered.slice(0, 5).filter((item) => item.model === 'Tovas').length).toBeLessThan(5);
    expect(new Set(ordered.map((item) => item.id)).size).toBe(10);
  });
  it('orders oldest first without promotion priority', () => {
    expect(orderListingFeed(items, 'oldest', now, 99).map(item => item.id)).toEqual([
      'featured-b', 'featured-a', 'normal-a', 'normal-b', 'normal-c',
    ]);
  });
  it('sanitizes persisted or route-provided admin sort after switching accounts', () => {
    expect(allowedListingSort('oldest', false)).toBe('recommended');
    expect(allowedListingSort('oldest', true)).toBe('oldest');
    expect(allowedListingSort('newest', false)).toBe('newest');
  });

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


describe('pagination display order', () => {
  it('keeps the exact visible prefix when the next page ranks ahead of it', () => {
    const first = orderListingFeed(items.slice(0, 2), 'recommended', now, 481516);
    const next = orderListingFeed(items, 'recommended', now, 481516);
    const displayed = appendListingFeed(first, next);
    expect(displayed.slice(0, first.length).map(x => x.id)).toEqual(first.map(x => x.id));
    expect(new Set(displayed.map(x => x.id)).size).toBe(items.length);
  });
  it('does not move rows for a late promoted response or promotion expiry', () => {
    const previous = [{id:'a',price:1}, {id:'b',price:2}];
    expect(appendListingFeed(previous, [{id:'promoted',price:3}, previous[1], previous[0]]).map(x => x.id)).toEqual(['a','b','promoted']);
    expect(reconcileRecommendedListingFeed(previous, [{id:'promoted',price:3}, previous[1], previous[0]], true).map(x => x.id)).toEqual(['promoted','b','a']);
    expect(reconcileRecommendedListingFeed(previous, [{id:'promoted',price:3}, previous[1], previous[0]], false).map(x => x.id)).toEqual(['a','b','promoted']);
  });
  it('keeps updated prices and drops unavailable listings', () => {
    expect(appendListingFeed([{id:'a',price:1}, {id:'b',price:2}], [{id:'c',price:3},{id:'a',price:10}])).toEqual([{id:'a',price:10},{id:'c',price:3}]);
  });
  it('a new view starts from the requested ranking', () => {
    const ranked = orderListingFeed(items, 'priceLow', now, 42);
    expect(appendListingFeed([], ranked)).toEqual(ranked);
  });
});
