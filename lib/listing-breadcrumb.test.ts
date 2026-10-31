import { describe, expect, it } from 'vitest';
import { applyListingRouteParams, type ListingSessionSnapshot } from '../store/listings';

const previous: ListingSessionSnapshot = {
  filters: {
    category: 'suv', brands: ['Other'], models: ['Old'],
    locationQuery: 'Ankara', minPrice: '100', maxPrice: '200',
  },
  query: 'old search', sort: 'priceHigh', feedSeed: 7,
  initialNumItems: 48, scrollOffset: 900, anchorListingId: 'old', anchorIndex: 20,
};

describe('listing breadcrumb navigation', () => {
  it.each([
    ['all', '', '', [], []],
    ['automobile', '', '', [], []],
    ['automobile', 'Aurin', '', ['Aurin'], []],
    ['automobile', 'Aurin', 'A4', ['Aurin'], ['A4']],
  ] as const)('applies %s / %s / %s without stale filters', (category, brand, model, brands, models) => {
    const next = applyListingRouteParams(previous, {
      category, brand, model, q: '', location: '', minPrice: '', maxPrice: '', sort: 'recommended',
    });
    expect(next.filters).toEqual({ category, brands, models, locationQuery: '', minPrice: '', maxPrice: '' });
    expect(next.query).toBe('');
    expect(next.sort).toBe('recommended');
    expect(next.scrollOffset).toBe(0);
    expect(next.anchorListingId).toBeUndefined();
    expect(next.initialNumItems).toBe(12);
  });
});
