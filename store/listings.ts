import { create } from 'zustand';

import type { ListingFeedSortMode } from '@/lib/listingFeedOrder';
import type { VehicleCategory } from '@/types/vehicle';

export type ListingFilters = {
  category: VehicleCategory | 'all';
  brands: string[];
  models: string[];
  locationQuery: string;
  minPrice: string;
  maxPrice: string;
};

export type ListingRouteParams = {
  category?: string | string[];
  q?: string | string[];
  brand?: string | string[];
  model?: string | string[];
  location?: string | string[];
  minPrice?: string | string[];
  maxPrice?: string | string[];
  sort?: string | string[];
};

export type ListingSessionSnapshot = {
  filters: ListingFilters;
  query: string;
  sort: ListingFeedSortMode;
  feedSeed: number;
  initialNumItems: number;
  scrollOffset: number;
  anchorListingId?: string;
  anchorIndex?: number;
};

// İlk ekran küçük bir sayfayla açılır; devamı 20'şer kayıt yüklenir.
const PAGE_SIZE = 12;
const VALID_CATEGORIES = new Set<VehicleCategory>([
  'automobile', 'suv', 'electric', 'motorcycle', 'commercial', 'marine',
  'caravan', 'classic', 'atv', 'utv', 'scrap',
]);
const VALID_SORTS = new Set<ListingFeedSortMode>(['recommended', 'newest', 'oldest', 'priceLow', 'priceHigh']);
const ROUTE_PARAM_KEYS: (keyof ListingRouteParams)[] = [
  'category', 'q', 'brand', 'model', 'location', 'minPrice', 'maxPrice', 'sort',
];

export const emptyListingFilters = (): ListingFilters => ({
  category: 'all',
  brands: [],
  models: [],
  locationQuery: '',
  minPrice: '',
  maxPrice: '',
});

export const createListingFeedSeed = () => Math.floor(Math.random() * 0x7fffffff);

export function hasListingRouteParams(params: ListingRouteParams): boolean {
  return ROUTE_PARAM_KEYS.some((key) => params[key] !== undefined);
}

export function listingRouteSignature(params: ListingRouteParams): string {
  return ROUTE_PARAM_KEYS.map((key) => {
    const value = params[key];
    return `${key}:${Array.isArray(value) ? value.join('\u0001') : value ?? ''}`;
  }).join('|');
}

export function applyListingRouteParams(
  current: ListingSessionSnapshot,
  params: ListingRouteParams,
): ListingSessionSnapshot {
  if (!hasListingRouteParams(params)) return current;

  const categoryValue = scalarValue(params.category);
  const sortValue = scalarValue(params.sort) as ListingFeedSortMode;
  return {
    filters: {
      category: VALID_CATEGORIES.has(categoryValue as VehicleCategory)
        ? categoryValue as VehicleCategory
        : 'all',
      brands: uniqueValues(params.brand),
      models: uniqueValues(params.model),
      locationQuery: scalarValue(params.location),
      minPrice: numericValue(params.minPrice),
      maxPrice: numericValue(params.maxPrice),
    },
    query: scalarValue(params.q),
    sort: VALID_SORTS.has(sortValue) ? sortValue : 'recommended',
    feedSeed: current.feedSeed === 0x7ffffffe ? 1 : current.feedSeed + 1,
    initialNumItems: PAGE_SIZE,
    scrollOffset: 0,
    anchorListingId: undefined,
    anchorIndex: undefined,
  };
}

export function loadedListingPageSize(itemCount: number): number {
  return Math.max(PAGE_SIZE, Math.ceil(itemCount / PAGE_SIZE) * PAGE_SIZE);
}

function valuesFor(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value])
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean);
}

function uniqueValues(value: string | string[] | undefined): string[] {
  return [...new Set(valuesFor(value))];
}

function scalarValue(value: string | string[] | undefined): string {
  const selected = Array.isArray(value) ? value[0] : value;
  return selected?.trim() ?? '';
}

function numericValue(value: string | string[] | undefined): string {
  return scalarValue(value).replace(/[^0-9]/g, '');
}

type ListingSessionState = ListingSessionSnapshot & {
  saveView: (view: Pick<ListingSessionSnapshot, 'filters' | 'query' | 'sort' | 'feedSeed'>) => void;
  applyRoute: (params: ListingRouteParams) => ListingSessionSnapshot;
  rememberLoadedItems: (itemCount: number) => void;
  rememberScroll: (scrollOffset: number, anchorListingId?: string, anchorIndex?: number) => void;
  resetScroll: () => void;
  resetResults: () => void;
};

export const useListingSession = create<ListingSessionState>((set, get) => ({
  filters: emptyListingFilters(),
  query: '',
  sort: 'recommended',
  feedSeed: createListingFeedSeed(),
  initialNumItems: PAGE_SIZE,
  scrollOffset: 0,
  anchorListingId: undefined,
  anchorIndex: undefined,
  saveView: (view) => set(view),
  applyRoute: (params) => {
    const next = applyListingRouteParams(get(), params);
    set(next);
    return next;
  },
  rememberLoadedItems: (itemCount) => set((state) => ({
    initialNumItems: Math.max(state.initialNumItems, loadedListingPageSize(itemCount)),
  })),
  rememberScroll: (scrollOffset, anchorListingId, anchorIndex) => set({
    scrollOffset: Math.max(0, scrollOffset),
    anchorListingId,
    anchorIndex,
  }),
  resetScroll: () => set({ scrollOffset: 0, anchorListingId: undefined, anchorIndex: undefined }),
  resetResults: () => set({
    initialNumItems: PAGE_SIZE,
    scrollOffset: 0,
    anchorListingId: undefined,
    anchorIndex: undefined,
  }),
}));
