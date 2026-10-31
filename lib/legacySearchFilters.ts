export type LegacySearchFilters = {
  minPrice?: number;
  maxPrice?: number;
  category?: string;
  brands?: string[];
  models?: string[];
  locationQuery?: string;
};

type FilterableListing = {
  category?: string;
  brand: string;
  model: string;
  location: string;
  price: number;
};

// An older development deployment only exposes the first 100 text hits.
// Apply the same detail filters locally and mark that result as partial in UI.
export function filterLegacySearchListings<T extends FilterableListing>(
  listings: readonly T[],
  filters: LegacySearchFilters,
): T[] {
  const category = filters.category && filters.category !== 'all' ? filters.category : undefined;
  const location = filters.locationQuery?.trim().toLocaleLowerCase('tr-TR');
  return listings.filter((listing) =>
    (!category || (listing.category ?? 'automobile') === category)
    && (!filters.brands?.length || filters.brands.includes(listing.brand))
    && (!filters.models?.length || filters.models.includes(listing.model))
    && (!location || listing.location.toLocaleLowerCase('tr-TR').includes(location))
    && (filters.minPrice === undefined || listing.price >= filters.minPrice)
    && (filters.maxPrice === undefined || listing.price <= filters.maxPrice));
}
