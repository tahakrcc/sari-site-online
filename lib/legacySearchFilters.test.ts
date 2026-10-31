import { expect, test } from 'vitest';
import { filterLegacySearchListings } from './legacySearchFilters';

test('legacy search applies all detail filters to the returned text hits', () => {
  const hits = [
    { id: 'match', category: undefined, brand: 'Yamaho', model: 'R25', location: 'İstanbul, Kadıköy', price: 150 },
    { id: 'category', category: 'marine', brand: 'Yamaho', model: 'R25', location: 'İstanbul, Kadıköy', price: 150 },
    { id: 'brand', category: 'automobile', brand: 'Başka', model: 'R25', location: 'İstanbul, Kadıköy', price: 150 },
    { id: 'model', category: 'automobile', brand: 'Yamaho', model: 'MT07', location: 'İstanbul, Kadıköy', price: 150 },
    { id: 'location', category: 'automobile', brand: 'Yamaho', model: 'R25', location: 'Ankara', price: 150 },
    { id: 'low', category: 'automobile', brand: 'Yamaho', model: 'R25', location: 'İstanbul, Kadıköy', price: 99 },
    { id: 'high', category: 'automobile', brand: 'Yamaho', model: 'R25', location: 'İstanbul, Kadıköy', price: 201 },
  ];
  const filtered = filterLegacySearchListings(hits, {
    category: 'automobile', brands: ['Yamaho'], models: ['R25'],
    locationQuery: 'İSTANBUL', minPrice: 100, maxPrice: 200,
  });
  expect(filtered.map((hit) => hit.id)).toEqual(['match']);
  expect(hits).toHaveLength(7);
});
