import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ listing: undefined as any, alert: undefined as any, draft: null as any, states: 0, save: vi.fn(), id: 'car', player: 'buyer' }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useState: (initial: unknown) => {
  const index = s.states++;
  return index === 0 ? [s.draft, (value: unknown) => { s.draft = value; }] : [initial, vi.fn()];
} }));
vi.mock('react-native', () => ({ View: 'View', StyleSheet: { create: (v: unknown) => v } }));
vi.mock('expo-router', () => ({ useLocalSearchParams: () => ({ id: s.id }) }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ back: vi.fn() }) }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('@/components/ui/ActionButton', () => ({ ActionButton: 'Button' }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('@/components/ui/MarketHeader', () => ({ MarketHeader: 'Header' }));
vi.mock('@/components/ui/keyboard-safe-layout', () => ({ KeyboardSafeForm: 'Form' }));
vi.mock('@/lib/localizedAlert', () => ({ LocalizedAlert: { alert: vi.fn() } }));
vi.mock('@/hooks/useMarketData', () => ({ useListingByIdRaw: () => s.listing }));
vi.mock('@/store/player', () => ({ usePlayerStore: (read: any) => read({ player: { id: s.player } }) }));
vi.mock('@/hooks/api', () => ({
  useMyPriceAlertForListing: () => s.alert,
  useListingPriceContext: () => null,
  useWatchlistMutations: () => ({ setPriceAlert: s.save }),
  useListingMutations: () => ({ updateListingPrice: s.save, removeListing: vi.fn() }),
}));
import Screen from '../app/price-alert/[id]';
vi.stubGlobal('React', React);
function nodes(e: any): any[] {
  if (!e || typeof e !== 'object') return [];
  if (Array.isArray(e)) return e.flatMap(nodes);
  return [e, ...nodes(e.props?.children)];
}
function render() { s.states = 0; return nodes(Screen()); }
beforeEach(() => { vi.clearAllMocks(); s.listing = undefined; s.alert = undefined; s.draft = null; s.id = 'car'; s.player = 'buyer'; });
it('separates pending from missing and waits for the targeted alarm', () => {
  expect(render().some(n => n.props?.children === 'Fiyat bilgileri yükleniyor…')).toBe(true);
  s.listing = null;
  expect(render().some(n => n.props?.children === 'İlan artık aktif değil.')).toBe(true);
  s.listing = { id: 'car', sellerId: 'seller', price: 1_000_000 };
  expect(render().some(n => n.type === 'Input')).toBe(false);
  s.alert = { targetPrice: 840_000 };
  expect(render().find(n => n.type === 'Input').props.value).toBe('840000');
});
it('initializes a loaded seller price and preserves edits across updates', () => {
  s.player = 'seller'; s.listing = { id: 'car', sellerId: 'seller', price: 1_000_000 };
  const input = render().find(n => n.type === 'Input');
  expect(input.props.value).toBe('1000000');
  input.props.onChangeText('925000');
  s.listing.price = 1_100_000;
  expect(render().find(n => n.type === 'Input').props.value).toBe('925000');
  s.id = 'other';
  expect(render().find(n => n.type === 'Input').props.value).toBe('1100000');
});
it('does not submit zero or invalid amounts', async () => {
  s.listing = { id: 'car', sellerId: 'seller', price: 1_000_000 }; s.alert = null;
  render().find(n => n.type === 'Input').props.onChangeText('0');
  const button = render().find(n => n.type === 'Button');
  expect(button.props.disabled).toBe(true);
  await button.props.onPress();
  expect(s.save).not.toHaveBeenCalled();
});
