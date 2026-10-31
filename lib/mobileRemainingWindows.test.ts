import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ active: true, cursor: 0, overrides: {} as Record<number, unknown>, rows: [] as any[], cars: [] as any[], auction: [] as any[],
  incoming: [] as any[], mine: [] as any[], requests: [] as any[], page: vi.fn(), query: vi.fn(), garage: vi.fn(), more: vi.fn(), incomingMore: vi.fn(), mineMore: vi.fn(), requestMore: vi.fn(), push: vi.fn(), mutate: vi.fn(), clock: vi.fn(),
}));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: unknown) => [Object.hasOwn(s.overrides, s.cursor) ? s.overrides[s.cursor++] : (s.cursor++, initial), vi.fn()],
  useMemo: (read: () => unknown) => read(), useEffect: () => {},
}));
vi.mock('react-native', () => ({ View: 'View', Switch: 'Switch', Pressable: 'Pressable', ScrollView: 'ScrollView', FlatList: 'FlatList', SectionList: 'SectionList', TextInput: 'Input', ActivityIndicator: 'Spinner', StyleSheet: { create: (v: unknown) => v } }));
vi.mock('expo-router', () => ({ Redirect: 'Redirect' }));
vi.mock('expo-image', () => ({ Image: 'Image' }));
vi.mock('convex/react', () => ({ useQuery: s.query, useMutation: () => s.mutate, usePaginatedQuery: s.page }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeArea' }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'Screen' }));
vi.mock('@/components/ui/AppModal', () => ({ AppModal: 'Modal' }));
vi.mock('@/components/ui/KeyboardModalFrame', () => ({ KeyboardModalFrame: 'Frame' }));
vi.mock('@/components/ui/ModalScrollArea', () => ({ ModalScrollArea: 'ModalScroll' }));
vi.mock('@/components/ui/keyboard-safe-layout', () => ({ KeyboardSafeForm: 'Form' }));
vi.mock('@/components/ui/AmountDialog', () => ({ AmountDialog: 'AmountDialog' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/components/ui/VehiclePhoto', () => ({ VehiclePhoto: 'Photo' }));
vi.mock('@/components/ui/BrandIdentityMark', () => ({ BrandIdentityMark: 'Brand' }));
vi.mock('@/components/duel/Duel3DComparison', () => ({ Duel3DComparison: 'Comparison' }));
vi.mock('@/store/player', () => ({ usePlayerStore: (read: any) => read({ player: { id: 'me', level: 100, balance: 1000 } }) }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ push: s.push, back: vi.fn() }) }));
vi.mock('@/hooks/useMarketData', () => ({ useMyVehiclesPaged: s.garage }));
vi.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => s.active }));
vi.mock('@/hooks/useScreenNow', () => ({ useScreenNow: s.clock }));
vi.mock('@/hooks/api', () => ({
  useIncomingGalleryDeals: () => ({ items: s.incoming, canLoadMore: true, loadMore: s.incomingMore }),
  useMyGalleryDeals: () => ({ items: s.mine, canLoadMore: true, loadMore: s.mineMore }),
  useMyBuyRequests: () => ({ items: s.requests, canLoadMore: true, loadMore: s.requestMore }),
  useGalleryDealMutations: () => ({ respondToGalleryDeal: s.mutate }), useBuyRequestMutations: () => ({ closeBuyRequest: s.mutate }),
}));
import Wanted from '../app/wanted';
import DailyDuel from '../app/daily-duel';
import GalleryDeals from '../app/gallery/deals';
import Auctions from '../app/auctions';
vi.stubGlobal('React', React);
function nodes(v: any): any[] { return !v || typeof v !== 'object' ? [] : Array.isArray(v) ? v.flatMap(nodes) : [v, ...nodes(v.props?.children)]; }
beforeEach(() => {
  vi.clearAllMocks(); s.cursor = 0; s.overrides = {}; s.rows = []; s.cars = []; s.auction = []; s.incoming = []; s.mine = []; s.requests = [];
  s.garage.mockReturnValue({ items: [], canLoadMore: false }); s.clock.mockReturnValue(0);
  s.page.mockImplementation(() => ({ results: s.rows, status: 'CanLoadMore', loadMore: s.more }));
  s.query.mockImplementation(() => ({ vehicles: s.cars, phase: 'selection', history: [], live: s.auction, upcoming: [], finished: [] }));
});
it.each(['market', 'mine'])('Wanted only subscribes to the visible %s tab and keeps a closed garage skipped', tab => {
  s.overrides[0] = tab;
  s.rows = Array.from({ length: 1000 }, (_, i) => ({ _id: `r-${i}`, buyerId: 'them', price: 100, expiresAt: Date.now() + 60_000 }));
  const list = nodes(Wanted()).find(v => v.type === 'FlatList');
  expect(s.page.mock.calls[0][1] === 'skip').toBe(tab !== 'market');
  expect(s.page.mock.calls[1][1] === 'skip').toBe(tab !== 'mine');
  expect(s.garage).toHaveBeenCalledWith('', 40, false, undefined);
  expect(list.props.data).toHaveLength(1000);
  expect(nodes(list).some(v => v.type?.name === 'WantedCard')).toBe(false);
  expect(list.props.renderItem({ item: s.rows[0] }).props.row).toBe(s.rows[0]);
  list.props.ListFooterComponent.props.onPress(); expect(s.more).toHaveBeenCalledWith(20);
});
it('opens the garage query only while a wanted request is selected', () => {
  s.overrides[4] = { _id: 'request-1', brand: 'Car', model: 'Model', price: 100 }; Wanted();
  expect(s.garage).toHaveBeenCalledWith('', 40, true, 'request-1');
});
it('duel screen removes manual picker and offers automatic participation', async () => {
  s.page.mockReturnValue({ results: [], status: 'Exhausted' });
  s.cars = [{ gameId: 'car-0', brand: 'Car', model: 'Model', trim: '', category: 'automobile', year: 2025, mileage: 10, marketValue: 100 }];
  const eligible = DailyDuel() as any;
  const tree = nodes(eligible.type(eligible.props));
  expect(tree.some(v => v.type === 'FlatList' || v.type === 'Modal')).toBe(false);
  const toggle = tree.find(v => v.type === 'Switch' && v.props.accessibilityLabel === 'Otomatik düello katılımı');
  expect(toggle).toBeDefined();
  expect(tree.some(v => v.props?.children === 'Bugünkü düellom')).toBe(false);
  expect(tree.some(v => v.props?.children === 'Yeni rakipler bekleniyor')).toBe(true);
  await toggle.props.onValueChange(true);
  expect(s.mutate).toHaveBeenCalledWith({ enabled: true });
});
it('gallery deals lazily render three sections and retain all pagination sources', async () => {
  s.incoming = [{ id: 'in', status: 'pending', mode: 'outright', price: 100 }];
  s.requests = [{ id: 'request', status: 'active', maxPrice: 100 }];
  s.mine = Array.from({ length: 1000 }, (_, i) => ({ id: `mine-${i}`, status: 'countered', price: 100, mode: 'outright' }));
  const list = nodes(GalleryDeals()).find(v => v.type === 'SectionList');
  expect(list.props.sections.map((v: any) => v.data.length)).toEqual([1, 1, 1000]);
  const section = list.props.sections[0];
  const card = list.props.renderItem({ item: section.data[0], section });
  await nodes(card).find(v => v.props?.accessibilityLabel === 'Kabul et').props.onPress();
  expect(s.mutate).toHaveBeenCalledWith({ dealId: 'in', action: 'accept' });
  expect(list.props.renderItem({ item: s.mine[0], section: list.props.sections[2] })).toBeTruthy();
  list.props.ListFooterComponent.props.onPress();
  for (const more of [s.incomingMore, s.mineMore, s.requestMore]) expect(more).toHaveBeenCalledOnce();
});
it('auctions hide scheduled cars until reveal and open the selected session', () => {
  const startsAt = new Date('2026-10-20T20:00:00+03:00').getTime();
  s.query.mockReturnValue({ sessions: [
    { id: 'hidden', status: 'scheduled', startsAt, revealAt: startsAt - 15 * 60_000, lots: [null, null, null] },
    { id: 'live', status: 'live', startsAt, revealAt: startsAt - 15 * 60_000,
      lots: Array.from({ length: 3 }, (_, index) => ({ id: `lot-${index}`, vehicleTitle: `Araç ${index + 1}`,
        status: 'live', startsAt, currentPrice: 100_000 })) },
  ], live: [], upcoming: [] });
  const tree = nodes(Auctions());
  const sessions = tree.filter(v => v.type === 'Pressable' && v.props.accessibilityLabel?.includes('açık artırma oturumu'));
  expect(sessions).toHaveLength(2);
  expect(nodes(sessions[0]).some(v => v.props?.children === 'Araçlar henüz gizli')).toBe(true);
  expect(nodes(sessions[0]).some(v => v.props?.children === 'Araç 1')).toBe(false);
  expect(nodes(sessions[1]).filter(v => v.props?.children === 'Araç 1')).toHaveLength(1);
  sessions[1].props.onPress();
  expect(s.push).toHaveBeenCalledWith('/auction-session/live');
});

it('skips duel dashboard and feed subscriptions while inactive', () => {
  s.active = false;
  const wrapper = DailyDuel();
  (wrapper.type as any)(wrapper.props);
  expect(s.query.mock.calls.at(-1)?.[1]).toBe('skip');
  expect(s.page.mock.calls.at(-1)?.[1]).toBe('skip');
  s.active = true;
});
