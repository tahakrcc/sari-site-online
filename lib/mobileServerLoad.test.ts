import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ cursor: 0, overrides: {} as Record<number, unknown>, candidates: vi.fn(), garage: vi.fn(), focused: true, dashboard: vi.fn(), effects: [] as Array<{ effect: () => void; deps: unknown[] }>, gallery: undefined as any, listing: undefined as any,
  inspect: vi.fn(), shared: vi.fn(), permission: vi.fn(), pendingPermissions: vi.fn(() => []), migrate: vi.fn(async () => true), clock: vi.fn(), query: vi.fn(), mutation: vi.fn(), presets: vi.fn(() => []),
}));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useState: (v: unknown) => [Object.hasOwn(s.overrides, s.cursor) ? s.overrides[s.cursor++] : (s.cursor++, v), vi.fn()], useCallback: (fn: unknown) => fn, useRef: (v: unknown) => ({ current: v }), useMemo: (fn: () => unknown) => fn(), useEffect: (effect: () => void, deps: unknown[]) => s.effects.push({ effect, deps }) }));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable', FlatList: 'FlatList', ScrollView: 'ScrollView', ActivityIndicator: 'Spinner', Platform: { OS: 'ios' }, StyleSheet: { create: (v: unknown) => v } }));
vi.mock('expo-router', () => ({ useIsFocused: () => s.focused, useLocalSearchParams: () => ({ id: 'other', listingId: 'listing' }) }));
vi.mock('convex/react', () => ({ useQuery: s.query, useMutation: () => s.mutation, useConvex: () => ({}), usePaginatedQuery: () => ({ results: [], status: 'Exhausted' }) }));
vi.mock('react-native-keyboard-controller', () => ({ KeyboardAvoidingView: 'Keyboard', KeyboardToolbar: 'Toolbar' }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeArea', useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('@/components/vehicle/TradeConfirmation', () => ({ TradeConfirmation: 'Confirmation' }));
vi.mock('@/components/ui/KeyboardModalFrame', () => ({ KeyboardModalFrame: 'Frame' }));
vi.mock('@/hooks/useWithdrawGalleryDeal', () => ({ useWithdrawGalleryDeal: () => ({}) }));
vi.mock('@/components/vehicle/GalleryVehiclePickerModal', () => ({ GalleryVehiclePickerModal: 'Picker' }));
vi.mock('@/components/ui/ScreenState', () => ({ ScreenState: 'State' }));
vi.mock('@/components/gallery/GalleryUpgradeModal', () => ({ GalleryUpgradeModal: 'Upgrade' }));
vi.mock('@/components/ui/AppModal', () => ({ AppModal: 'Modal' }));
vi.mock('@/components/ui/ModalScrollArea', () => ({ ModalScrollArea: 'ModalScroll' }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'Screen' }));
vi.mock('@/components/ui/keyboard-safe-layout', () => ({ KeyboardSafeForm: 'Form' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/components/ui/PlayerAvatar', () => ({ PlayerAvatar: 'Avatar' }));
vi.mock('@/components/ui/BadgeChip', () => ({ BadgeChip: 'Badge', BadgeGlyph: 'BadgeGlyph' }));
vi.mock('@/data/badgeVisuals', () => ({ BADGE_ART: {}, BADGE_RARITIES: {}, LEAGUE_ART: {} }));
vi.mock('@/components/ui/VehiclePhoto', () => ({ VehiclePhoto: 'Photo' }));
vi.mock('@/components/ui/ActionButton', () => ({ ActionButton: 'Button' }));
vi.mock('@/components/gallery/GalleryTiersPreview', () => ({ GalleryTiersPreview: 'Tiers' }));
vi.mock('@/components/3d/WebViewGalleryViewer', () => ({ WebViewGalleryViewer: 'Viewer' }));
vi.mock('@/components/auction/AuctionVehicleStage', () => ({ AuctionVehicleStage: 'Stage' }));
vi.mock('@/components/auction/AuctionPresence', () => ({ AuctionPresence: 'Presence' }));
vi.mock('@/lib/localizedAlert', () => ({ LocalizedAlert: { alert: vi.fn() } }));
vi.mock('@/lib/haptics', () => ({ haptics: {} }));
vi.mock('@/lib/sound', () => ({ sfx: {} }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ back: vi.fn() }) }));
vi.mock('@/store/player', () => ({ usePlayerStore: (read: any) => read({ player: { id: 'me', level: 100, balance: 1000, showcaseVehicleIds: [], gallery: s.gallery } }) }));
vi.mock('@/hooks/useMarketData', () => ({ useMyVehiclesPaged: s.garage, useMyVehicleDeclarationDefaults: () => undefined, useGallerySaleCandidatesPaged: s.candidates, useListingByIdRaw: () => s.listing, useListingById: () => s.listing, useVehicleById: () => undefined, useVehiclesByIds: () => [] }));
vi.mock('@/hooks/useAnimationFrameCallback', () => ({ useAnimationFrameCallback: () => vi.fn() }));
vi.mock('@/hooks/useClockRefresh', () => ({ useMinuteNow: () => 0 }));
vi.mock('@/hooks/useScreenNow', () => ({ useScreenNow: s.clock }));
vi.mock('@/data/messagePresets', () => ({ presetsForAudience: s.presets }));
vi.mock('@/hooks/api', () => ({
 useListingMutations: () => ({}), useListingFeePreview: () => undefined,
 useTradeVehicleCandidates: s.candidates, useTradeOffersForListing: () => ({ items: [], isLoading: false }), useTradeOfferById: () => ({}), useTradeOfferMutations: () => ({}),
 useActiveBuyRequest: () => undefined, usePublicProfile: () => undefined, useGalleryDealMutations: () => ({}),
 useGalleryDashboard: s.dashboard, useGalleryDashboardMutations: () => ({}),
 useAnyListing: () => s.listing, useThread: () => undefined, useThreadMessages: () => ({ items: [] }),
 useMessagingMutations: () => ({}), useOfferMutations: () => ({}), useOffersForListing: () => [],
 useOffersForListingState: () => ({ items: [], isLoading: false }),
 useMyInspectionForListing: s.inspect, useSharedReport: s.shared, useInspectionPermission: s.permission,
 usePendingInspectionRequests: s.pendingPermissions,
 useGalleryProfileMutations: () => ({ migrateLegacyGalleryFlag: s.migrate }),
}));
vi.mock('@/components/vehicle/PhotoThumbnail', () => ({ PhotoThumbnail: 'Thumbnail' }));
vi.mock('@/components/vehicle/BodyConditionSelector', () => ({ BodyConditionSelector: 'Body' }));
vi.mock('@/components/ui/LocationPicker', () => ({ LocationPicker: 'Location' }));
vi.mock('@/components/tutorial/GuideTargets', () => ({
 GuideKeyboardSafeForm: 'Form', GuideTarget: 'Guide',
 useGuideTargets: () => ({ register: vi.fn(), measure: vi.fn(), revealAndMeasure: vi.fn() }),
}));
vi.mock('@/providers/NetworkStatusProvider', () => ({ useNetworkStatus: () => ({ isOffline: false }) }));
vi.mock('@/lib/listingImage', () => ({ prepareListingImage: vi.fn() }));
vi.mock('expo-file-system/legacy', () => ({}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
import Create from '../app/(tabs)/create';
import Conversation from '../app/conversation/[id]';
import Gallery from '../app/gallery/manage';
import GallerySell from '../app/gallery/sell';
import Trade from '../app/trade/[id]';
import Dashboard from '../app/gallery/dashboard';
import Auction from '../app/auction/[id]';
vi.stubGlobal('React', React);
beforeEach(() => { vi.clearAllMocks(); s.focused = true; s.cursor = 0; s.overrides = {}; s.candidates.mockReturnValue({ items: [] }); s.effects = []; s.gallery = undefined; s.listing = { sellerId: 'them', sellerType: 'player' }; s.query.mockReturnValue(undefined); s.inspect.mockReturnValue(null); s.shared.mockReturnValue(null); s.permission.mockReturnValue('not_requested'); });
it('uses only the listing report for buyers and preserves inspection presets', () => {
 s.inspect.mockReturnValue({ id: 'old-report' }); Conversation();
 expect(s.inspect).toHaveBeenCalledWith('listing'); expect(s.shared).toHaveBeenCalledWith('listing');
 expect(s.permission).toHaveBeenCalledWith('listing', undefined);
 expect(s.presets).toHaveBeenCalledWith('buyer', true);
});
it.each(['seller', 'scrap'])('skips unused inspection queries for %s conversations', kind => {
 s.listing = kind === 'seller' ? { sellerId: 'me' } : { sellerId: 'system-scrap', category: 'scrap' };
 Conversation(); expect(s.inspect).toHaveBeenCalledWith(undefined); expect(s.shared).toHaveBeenCalledWith(undefined);
});
it.each([undefined, [], ['flag-pair']])('checks empty inventory for legacy migration without rerunning after gallery edits (%j)', owned => {
 s.gallery = { name: 'Gallery', ownedCustomizationIds: owned }; Gallery();
 s.effects.forEach(({ effect }) => effect()); expect(s.migrate).toHaveBeenCalledTimes(!owned?.length ? 1 : 0);
 const deps = s.effects[0].deps;
 s.effects = []; s.gallery = { ...s.gallery, name: 'Renamed' }; Gallery();
 expect(s.effects[0].deps).toEqual(deps);
});
it.each(['scheduled', 'live', 'settled', 'unsold', 'cancelled'])('runs the auction clock only for unfinished state %s', status => {
 s.query.mockReturnValue({ status, participants: [], lastFive: [], viewer: null }); Auction();
 expect(s.clock).toHaveBeenCalledWith(1000, status === 'live' || status === 'scheduled');
});

it.each([false, true])('gallery dashboard subscription follows focus=%s', focused => {
 s.focused = focused; Dashboard(); expect(s.dashboard).toHaveBeenCalledWith(focused);
});

it.each([[false, false], [false, true], [true, true]])('gallery selection open=%s selected=%s only loads candidates when needed', (open, selected) => {
 s.overrides[1] = open; s.overrides[2] = selected ? { id: 'car' } : undefined;
 GallerySell(); expect(s.candidates).toHaveBeenCalledWith('', undefined, 40, open || !selected);
});

function children(value: any): any[] { return !value || typeof value !== 'object' ? [] : Array.isArray(value) ? value.flatMap(children) : [value, ...children(value.props?.children)]; }
it.each([
  [false, false, true, false, true],
  [false, true, true, false, false],
  [true, true, true, false, true],
  [true, false, true, true, false],
  [true, false, false, false, false],
])('trade picker open=%s selected=%s focused=%s seller=%s controls candidate reads', (open, selected, focused, seller, enabled) => {
 s.focused = focused; s.listing = { sellerId: seller ? 'me' : 'them', price: 100 };
 s.overrides[2] = selected ? { listingId: 'other', vehicle: { id: 'car', mileage: 10, tradeValue: 100 } } : null;
 s.overrides[5] = open;
 Trade(); expect(s.candidates).toHaveBeenCalledWith('other', '', 'newest', enabled);
});
it.each([false, true])('trade picker visible=%s keeps 1000 cards lazy and preserves selection/pagination', visible => {
 s.overrides[5] = visible;
 const cars = Array.from({ length: 1000 }, (_, i) => ({ id: `car-${i}`, title: 'Car', tradeValue: 100 }));
 const more = vi.fn(); s.candidates.mockReturnValue({ items: cars, canLoadMore: true, loadMore: more });
 const picker = children(Trade()).find(node => node.type?.name === 'VehiclePicker');
 const select = vi.fn(); const list = children(picker.type({ ...picker.props, onSelect: select })).find(node => node.type === 'FlatList');
 expect(list.props.data).toHaveLength(visible ? 1000 : 0);
 expect(children(list).some(node => node.type === 'Photo')).toBe(false);
 if (visible) {
   list.props.renderItem({ item: cars[999] }).props.onPress(); expect(select).toHaveBeenCalledWith(cars[999]);
   list.props.ListFooterComponent.props.onPress(); expect(more).toHaveBeenCalledOnce();
 }
});

it('keeps the vehicle selector reachable when an empty page has more candidates', () => {
 s.candidates.mockReturnValue({ items: [], canLoadMore: true });
 const tree = children(Trade());
 expect(tree.some(node => node.props?.accessibilityLabel === 'Takasa verilecek aracı seç')).toBe(true);
 const picker = tree.find(node => node.type?.name === 'VehiclePicker');
 const more = vi.fn();
 const list = children(picker.type({ ...picker.props, onLoadMore: more })).find(node => node.type === 'FlatList');
 list.props.ListFooterComponent.props.onPress(); expect(more).toHaveBeenCalledOnce();
});
it('shows relevance during search and restores value sort controls after clearing search', () => {
 s.overrides[0] = 'test';
 const picker = children(Trade()).find(node => node.type?.name === 'VehiclePicker');
 const searching = children(picker.type(picker.props));
 expect(searching.some(node => node.type?.name === 'SortChip')).toBe(false);
 const cleared = children(picker.type({ ...picker.props, search: '' }));
 expect(cleared.filter(node => node.type?.name === 'SortChip')).toHaveLength(3);
});

function renderedText(value: any): string {
 if (value == null || typeof value === 'boolean') return '';
 if (typeof value !== 'object') return String(value);
 return Array.isArray(value) ? value.map(renderedText).join('') : renderedText(value.props?.children);
}
it.each([false, true])('create picker open=%s identifies partial counts without automatically fetching the whole garage', open => {
 const more = vi.fn();
 s.garage.mockReturnValue({ items: [{ id: 'car', listingEligibility: 'eligible' }], canLoadMore: true, loadMore: more });
 s.overrides[5] = true; // keep manual selection, independent of this pagination test
 s.overrides[17] = open;
 const tree = Create();
 expect(renderedText(tree)).toContain('yüklenenlerde 1 uygun');
 expect(renderedText(tree)).toContain('1 araç yüklendi · devamı var');
 s.effects.forEach(({ effect }) => effect());
 expect(more).not.toHaveBeenCalled();
 const list = children(tree).find(node => node.type === 'FlatList');
 list.props.ListFooterComponent.props.onPress(); expect(more).toHaveBeenCalledExactlyOnceWith(40);
});
it('create keeps selection and next-page loading reachable when the first 40 cars are ineligible', () => {
 const more = vi.fn();
 s.garage.mockReturnValue({ items: Array.from({ length: 40 }, (_, i) => ({ id: String(i), listingEligibility: 'listed' })), canLoadMore: true, loadMore: more });
 const tree = Create();
 expect(renderedText(tree)).not.toContain('İlana uygun araç bulunamadı');
 expect(children(tree).some(node => node.props?.accessibilityLabel === 'Garajdan vasıta seç')).toBe(true);
 const list = children(tree).find(node => node.type === 'FlatList');
 expect(renderedText(list.props.ListEmptyComponent)).toContain('Yüklenen araçlarda eşleşme yok');
 list.props.ListFooterComponent.props.onPress(); expect(more).toHaveBeenCalledWith(40);
});
it('create shows definitive counts only when all pages are loaded', () => {
 s.garage.mockReturnValue({ items: [{ id: 'car', listingEligibility: 'eligible' }], canLoadMore: false });
 const tree = Create();
 expect(renderedText(tree)).toContain('1 uygun');
 expect(renderedText(tree)).toContain('1 araç listeleniyor');
 expect(renderedText(tree)).not.toContain('devamı var');
});
