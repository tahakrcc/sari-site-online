vi.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => s.active }));
vi.mock('@/hooks/useAppFontScale', () => ({ useAppFontScale: () => s.scale }));
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ push: vi.fn(), watch: vi.fn(), mode: 'list', state: 0, active: true, scale: 1, width: 400, clock: vi.fn(), query: vi.fn() }));
vi.mock('react', async () => ({ ...await vi.importActual('react'), useEffect: () => {}, useMemo: (fn: any) => fn(), useState: (initial: any) => [s.state++ === 2 ? s.mode : initial, vi.fn()] }));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Button', ScrollView: 'Scroll', useWindowDimensions: () => ({ width: s.width }), StyleSheet: { create: (v: any) => v } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('convex/react', () => ({ useQuery: (_ref: any, args: any) => { s.query(args); return ({ markets: [{ brand: 'Adrio', price: 100, previousClose: 100, updatedAt: 60000, history: [100], quantity: 0, costBasis: 0, favorite: false, alertsEnabled: false }] }); }, useMutation: () => s.watch }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ push: s.push }) }));
vi.mock('@/hooks/useClockRefresh', () => ({ useMinuteNow: (enabled: boolean) => { s.clock(enabled); return 60000; } }));
vi.mock('@/components/ui/ScreenSafeArea', () => ({ ScreenSafeArea: 'Safe' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/BrandChart', () => ({ BrandChart: 'Chart' }));
vi.mock('@/components/ui/MarketPulse', () => ({ MarketPulse: 'Pulse' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/components/ui/BrandIdentityMark', () => ({ BrandIdentityMark: 'Identity' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('@/components/progression/BrandMarketGate', () => ({ BrandMarketGate: 'Gate' }));
import Screen from '../app/market/index';
vi.stubGlobal('React', React);
function nodes(node: any): any[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (typeof node.type === 'function') return nodes(node.type(node.props));
  return [node, ...nodes(node.props?.children)];
}
beforeEach(() => { s.state = 0; s.push.mockReset(); s.watch.mockReset().mockResolvedValue(undefined); });
describe.each(['list', 'grid'])('%s market cards', mode => {
  it('makes the brand, price, chart and change one detail target with separate action buttons', () => {
    s.mode = mode;
    const tree = nodes(Screen());
    const card = tree.find(n => n.type === 'Button' && n.props.accessibilityLabel?.startsWith('Adrio endeksini incele'));
    expect(card).toBeDefined();
    const content = nodes(card.props.children);
    expect(content.some(n => n.type === 'Identity')).toBe(true);
    expect(content.some(n => n.type === 'Chart')).toBe(true);
    expect(content.some(n => n.type === 'Text' && String(n.props.children).includes('₺'))).toBe(true);
    expect(content.some(n => n.type === 'Button')).toBe(false);
    card.props.onPress();
    expect(s.push).toHaveBeenCalledWith({ pathname: '/market/[brand]', params: { brand: 'Adrio' } });
    s.push.mockClear();
    tree.find(n => n.props.accessibilityLabel === 'Adrio favorilere ekle').props.onPress();
    expect(s.watch).toHaveBeenCalledWith({ brand: 'Adrio', favorite: true, alertsEnabled: false, targetPrice: undefined });
    expect(s.push).not.toHaveBeenCalled();
    tree.find(n => n.props.accessibilityLabel === 'Adrio fiyat alarmı kur').props.onPress();
    expect(s.push).toHaveBeenCalledExactlyOnceWith({ pathname: '/market/[brand]', params: { brand: 'Adrio', openAlert: '1' } });
  });
});

it('pauses queries and the clock when hidden', () => {
  s.active = false; nodes(Screen());
  expect(s.query).toHaveBeenLastCalledWith('skip');
  expect(s.clock).toHaveBeenLastCalledWith(false); s.active = true;
});
it('uses flexible full-width cards for large text', () => {
  s.mode = 'grid'; s.scale = 1.3;
  const tree = nodes(Screen());
  const card = tree.find(n => n.type === 'View' && Array.isArray(n.props.style) && n.props.style[0]?.minHeight === 194);
  expect(card.props.style[1].width).toBe('100%');
  expect(card.props.style[0].height).toBeUndefined();
  expect(tree.filter(n => n.type === 'Text').every(n => n.props.numberOfLines === undefined)).toBe(true);
  s.scale = 1;
});
