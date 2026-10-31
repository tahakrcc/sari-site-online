import { describe, expect, it } from 'vitest';

import {
  applyListingRouteParams,
  emptyListingFilters,
  hasListingRouteParams,
  listingRouteSignature,
  loadedListingPageSize,
  type ListingSessionSnapshot,
} from './listings';

const session = (): ListingSessionSnapshot => ({
  filters: { ...emptyListingFilters(), category: 'suv', brands: ['Volvo'] },
  query: 'xc90',
  sort: 'priceHigh',
  feedSeed: 42,
  initialNumItems: 60,
  scrollOffset: 840,
  anchorListingId: 'SSO-LIST-42',
  anchorIndex: 7,
});

describe('ilan listesi oturum kuralları', () => {
  it('parametresiz geri dönüşte mevcut oturumu değiştirmez', () => {
    const current = session();
    expect(hasListingRouteParams({})).toBe(false);
    expect(applyListingRouteParams(current, {})).toBe(current);
  });

  it('yeni yönlendirme parametrelerini eski filtrelerin önüne geçirir', () => {
    const next = applyListingRouteParams(session(), {
      category: 'electric',
      brand: ['Tesla', 'Tesla'],
      model: 'Model 3,Model Y',
      location: 'İstanbul, Kadıköy',
      minPrice: '1.000.000 ₺',
      q: 'uzun menzil',
      sort: 'newest',
    });

    expect(next.filters).toEqual({
      category: 'electric',
      brands: ['Tesla'],
      models: ['Model 3', 'Model Y'],
      locationQuery: 'İstanbul, Kadıköy',
      minPrice: '1000000',
      maxPrice: '',
    });
    expect(next.query).toBe('uzun menzil');
    expect(next.sort).toBe('newest');
    expect(next.scrollOffset).toBe(0);
    expect(next.initialNumItems).toBe(12);
    expect(next.anchorIndex).toBeUndefined();
  });

  it('yüklenen ilan sayısını tam sayfaya yuvarlayarak korur', () => {
    expect(loadedListingPageSize(0)).toBe(12);
    expect(loadedListingPageSize(12)).toBe(12);
    expect(loadedListingPageSize(13)).toBe(24);
    expect(loadedListingPageSize(21)).toBe(24);
    expect(loadedListingPageSize(59)).toBe(60);
  });

  it('aynı parametreleri kararlı bir imzaya dönüştürür', () => {
    expect(listingRouteSignature({ category: 'suv', brand: ['Volvo', 'BMW'] }))
      .toBe(listingRouteSignature({ brand: ['Volvo', 'BMW'], category: 'suv' }));
  });
});
