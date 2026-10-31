import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  review: vi.fn((): boolean | undefined => false), query: vi.fn(), cars: [] as any[], favorites: [] as any[], requests: [] as any[], loading: false, more: vi.fn(), toggle: vi.fn(),
  transactions: [] as any[], listings: [] as any[], deals: [] as any[], filter: 'all',
  transactionMore: vi.fn(), listingMore: vi.fn(), dealMore: vi.fn(), push: vi.fn(), withdraw: vi.fn(), profile: undefined as any,
}));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useMemo: (read: () => unknown) => read(), useState: () => [state.filter, vi.fn()],
}));
vi.mock('react-native', () => ({ FlatList: 'FlatList', SectionList: 'SectionList', ScrollView: 'ScrollView', View: 'View', Pressable: 'Pressable', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'Screen' }));
vi.mock('@/components/ui/VehiclePhoto', () => ({ VehiclePhoto: 'Photo' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/ScreenState', () => ({ ScreenState: 'ScreenState' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ navigate: state.push, push: state.push, back: vi.fn() }) }));
vi.mock('@/store/player', () => ({ usePlayerStore: (select: any) => select({ player: { id: 'me', reputation: { rating: 5, reviewCount: 0 } } }) }));
vi.mock('convex/react', () => ({ useQuery: state.query }));
vi.mock('@/hooks/useMarketData', () => ({ useCollectibleVehicles: () => state.cars, useVehiclesByIdsBatch: () => [] }));
vi.mock('@/hooks/api/useAds', () => ({ useAdPromotionStatus: () => null }));
vi.mock('@/hooks/useWithdrawGalleryDeal', () => ({ useWithdrawGalleryDeal: () => ({ withdraw: state.withdraw }) }));
vi.mock('@/hooks/useClockRefresh', () => ({ useSecondNow: () => 0 }));
vi.mock('@/hooks/api', () => ({
  useMyReviewForTransaction: state.review, usePlayerGalleries: () => [], usePublicProfile: () => state.profile,
  useReviewMutations: () => ({ requestReview: vi.fn() }),
  useWatchlistState: () => ({ favorites: state.favorites, alerts: [], isLoading: state.loading, canLoadMore: true, loadMore: state.more }),
  useWatchlistMutations: () => ({ toggleFavorite: state.toggle }),
  useBuyRequestsState: () => ({ items: state.requests, isLoading: state.loading, canLoadMore: true, loadMore: state.more }),
  useMyTransactions: () => ({ items: state.transactions, canLoadMore: true, loadMore: state.transactionMore }),
  useMyListingsPaged: () => ({ items: state.listings, canLoadMore: true, loadMore: state.listingMore }),
  useMyGalleryDeals: () => ({ items: state.deals, canLoadMore: true, loadMore: state.dealMore }),
  useMyActiveListingCounts: () => ({ total: state.listings.length }),
  useListingMutations: () => ({ removeListing: vi.fn() }),
}));
import TransactionHistory from '../app/transaction-history';
import MyListings from '../app/my-listings';
import Watchlist from '../app/watchlist';
import BuyRequests from '../app/buy-requests';
import Reviews from '../app/reviews';
import Collections from '../app/collections';
vi.stubGlobal('React', React);
function nodes(element: any): any[] {
  if (!element || typeof element !== 'object') return [];
  if (Array.isArray(element)) return element.flatMap(nodes);
  return [element, ...nodes(element.props?.children)];
}
beforeEach(() => { vi.clearAllMocks(); state.review.mockReturnValue(false); state.cars = []; state.query.mockReturnValue([]); state.transactions = []; state.listings = []; state.deals = []; state.filter = 'all'; state.favorites = []; state.requests = []; state.loading = false; state.profile = undefined; });
it('defers transaction card creation for 1000 rows and retains pagination', () => {
  const title = vi.fn(() => 'Car');
  state.transactions = Array.from({ length: 1000 }, (_, i) => ({ id: `tx-${i}`, buyerId: 'me', source: 'sale', get vehicleTitle() { return title(); }, completedAt: 0, price: 100 }));
  const list = nodes(TransactionHistory()).find(node => node.type === 'FlatList');
  expect(list).toBeDefined();
  expect(list.props.data).toHaveLength(1000);
  expect(title).not.toHaveBeenCalled();
  const row = list.props.data[999];
  expect(list.props.keyExtractor(row)).toBe('tx-999');
  expect(list.props.renderItem({ item: row })).toBeTruthy();
  expect(title).toHaveBeenCalledOnce();
  list.props.ListFooterComponent.props.onPress();
  expect(state.transactionMore).toHaveBeenCalledOnce();
});
it('retains transaction filters and shows only the acquired side of a trade', () => {
  state.transactions = [
    { id: 'bought', buyerId: 'me', source: 'sale' },
    { id: 'trade-in', buyerId: 'me', source: 'trade', tradeGroupId: 'g' },
    { id: 'trade-out', sellerId: 'me', buyerId: 'them', source: 'trade', tradeGroupId: 'g' },
  ];
  state.filter = 'trade';
  let list = nodes(TransactionHistory()).find(node => node.type === 'FlatList');
  expect(list.props.data.map((row: any) => row.id)).toEqual(['trade-in']);
  expect(list.props.renderItem({ item: list.props.data[0] })).toBeTruthy();
  state.filter = 'scrap';
  list = nodes(TransactionHistory()).find(node => node.type === 'FlatList');
  expect(list.props.data).toHaveLength(0);
  expect(list.props.ListEmptyComponent).toBeTruthy();
});
it('defers listing and gallery cards and preserves both pagination controls and actions', () => {
  const price = vi.fn(() => 100);
  state.listings = Array.from({ length: 1000 }, (_, i) => ({ id: `listing-${i}`, get price() { return price(); }, brand: 'Car', model: 'Model' }));
  state.deals = [{ id: 'deal-1', initiatedBy: 'seller', status: 'pending', price: 100, galleryName: 'Gallery' }];
  const list = nodes(MyListings()).find(node => node.type === 'SectionList');
  expect(list).toBeDefined();
  expect(list.props.sections.map((section: any) => section.data.length)).toEqual([1, 1000]);
  expect(price).not.toHaveBeenCalled();
  for (const section of list.props.sections) {
    const row = section.data[0];
    expect(list.props.keyExtractor(row)).toBe(`${row.kind}:${row.value.id}`);
    const card = list.props.renderItem({ item: row });
    nodes(card).find(node => node.type === 'Pressable').props.onPress();
    const footer = list.props.renderSectionFooter({ section });
    nodes(footer).find(node => node.type === 'Pressable').props.onPress();
  }
  expect(price).toHaveBeenCalledOnce();
  expect(state.push.mock.calls).toEqual([['/gallery/deal/deal-1'], ['/listing/listing-0']]);
  expect(state.listingMore).toHaveBeenCalledOnce();
  expect(state.dealMore).toHaveBeenCalledOnce();
});

it('defers 1000 favorites and retains opening, removing and pagination', () => {
  const title = vi.fn(() => 'Favorite');
  state.favorites = Array.from({ length: 1000 }, (_, i) => ({ id: `f-${i}`, listingId: `l-${i}`, get title() { return title(); }, canOpen: true, status: 'active', price: 100 }));
  const list = nodes(Watchlist()).find(node => node.type === 'FlatList');
  expect(list.props.data).toHaveLength(1000); expect(title).not.toHaveBeenCalled();
  const card = list.props.renderItem({ item: list.props.data[0] });
  const buttons = nodes(card).filter(node => node.type === 'Pressable');
  buttons[0].props.onPress(); buttons[1].props.onPress();
  expect(state.push).toHaveBeenCalledWith('/listing/l-0');
  expect(state.toggle).toHaveBeenCalledWith({ listingGameId: 'l-0' });
  list.props.ListFooterComponent.props.onPress(); expect(state.more).toHaveBeenCalledOnce();
});

it('defers 1000 buy requests and retains offer parameters and pagination', () => {
  const name = vi.fn(() => 'Gallery');
  state.requests = Array.from({ length: 1000 }, (_, i) => ({ id: `r-${i}`, galleryOwnerId: 'them', get galleryName() { return name(); }, maxPrice: 500 }));
  const list = nodes(BuyRequests()).find(node => node.type === 'FlatList');
  expect(list.props.data).toHaveLength(1000); expect(name).not.toHaveBeenCalled();
  const card = list.props.renderItem({ item: list.props.data[0] });
  nodes(card).find(node => node.props?.accessibilityLabel === 'Bu talebe aracımla teklif ver').props.onPress();
  expect(state.push).toHaveBeenCalledWith({ pathname: '/gallery/sell', params: { galleryId: 'them', buyRequestId: 'r-0', maxPrice: '500' } });
  list.props.ListFooterComponent.props.onPress(); expect(state.more).toHaveBeenCalledOnce();
});

it.each([Watchlist, BuyRequests])('preserves empty and loading states for %s', screen => {
  const empty = nodes(screen()).find(node => node.type === 'FlatList');
  expect(empty.props.data).toHaveLength(0); expect(empty.props.ListEmptyComponent).toBeTruthy();
  state.loading = true;
  const loading = nodes(screen()).find(node => node.type === 'FlatList');
  expect(loading.props.ListEmptyComponent.type).toBe('ScreenState');
});

it('defers review cards and preserves the review route and pagination', () => {
  const title = vi.fn(() => 'Car');
  state.transactions = Array.from({ length: 1000 }, (_, i) => ({ id: `tx-${i}`, buyerId: 'me', sellerId: 'them', buyerType: 'player', sellerType: 'player', source: 'listing', get vehicleTitle() { return title(); }, price: 100 }));
  const list = nodes(Reviews()).find(node => node.type === 'FlatList');
  expect(list.props.data).toHaveLength(1000); expect(title).not.toHaveBeenCalled();
  const card = list.props.renderItem({ item: list.props.data[0] });
  expect(state.review).not.toHaveBeenCalled();
  const action = nodes(card).find(node => node.type?.name === 'ReviewButton');
  action.type(action.props).props.onPress();
  expect(state.review).toHaveBeenCalledExactlyOnceWith('tx-0');
  expect(state.push).toHaveBeenCalledWith('/review/tx-0');
  list.props.ListFooterComponent.props.onPress(); expect(state.transactionMore).toHaveBeenCalledOnce();
});

it.each([undefined, true])('blocks a review action while loading or already submitted (%s)', reviewed => {
  state.transactions = [{ id: 'tx', buyerId: 'me', sellerId: 'them', buyerType: 'player', sellerType: 'player', source: 'listing', price: 100 }];
  const list = nodes(Reviews()).find(node => node.type === 'FlatList');
  const action = nodes(list.props.renderItem({ item: state.transactions[0] })).find(node => node.type?.name === 'ReviewButton');
  state.review.mockReturnValue(reviewed);
  const button = action.type(action.props);
  expect(button.props.disabled).toBe(true); button.props.onPress(); expect(state.push).not.toHaveBeenCalled();
});
it('loads collection listing details only for mounted rows, including beyond the old 50-ID limit', () => {
  state.cars = Array.from({ length: 300 }, (_, i) => ({ id: `car-${i}`, currentOwner: { id: 'owner', type: 'player' } }));
  const list = nodes(Collections()).find(node => node.type === 'FlatList');
  expect(list.props.data).toHaveLength(300); expect(state.query).not.toHaveBeenCalled();
  state.query.mockReturnValue([{ id: 'listing-299', vehicleId: 'car-299' }]);
  const row = list.props.renderItem({ item: state.cars[299] });
  const card = row.type(row.props);
  expect(state.query).toHaveBeenCalledExactlyOnceWith(expect.anything(), { gameIds: ['car-299'] });
  card.props.onOpen(); expect(state.push).toHaveBeenCalledWith('/listing/listing-299');
  card.props.onOpenOwner(); expect(state.push).toHaveBeenCalledWith('/player/owner');
});

it('opens a collectible owner gallery without requiring that gallery in the first directory page', () => {
  state.cars = [{ id: 'rare-car', currentOwner: { id: 'owner-after-page-one', type: 'player' } }];
  state.profile = { id: 'owner-after-page-one', gallery: { name: 'Uzak Galeri' } };
  state.query.mockReturnValue([]);
  const list = nodes(Collections()).find(node => node.type === 'FlatList');
  const row = list.props.renderItem({ item: state.cars[0] });
  const card = row.type(row.props);
  card.props.onOpen();
  expect(state.push).toHaveBeenCalledWith('/gallery/owner-after-page-one');
});
