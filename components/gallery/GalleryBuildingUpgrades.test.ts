import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ query: vi.fn(), purchase: vi.fn(), gallery: { benefits: { tier: 2 }, ownedCustomizationIds: [] as string[], equippedCustomizationIds: [] as string[] }, values: [] as unknown[], refs: [] as { current: unknown }[], index: 0, refIndex: 0 }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: unknown) => { const index = s.index++; if (!(index in s.values)) s.values[index] = initial; return [s.values[index], (value: unknown) => { s.values[index] = value; }]; },
  useRef: (initial: unknown) => { const index = s.refIndex++; return s.refs[index] ?? (s.refs[index] = { current: initial }); },
}));
vi.mock('react-native', () => ({ Pressable: 'Button', View: 'View', StyleSheet: { create: (v: unknown) => v } }));
vi.mock('convex/react', () => ({ useQuery: s.query, useMutation: () => s.purchase }));
vi.mock('@/components/ui/AppModal', () => ({ AppModal: 'Modal' }));
vi.mock('@/components/ui/ModalScrollArea', () => ({ ModalScrollArea: 'Scroll' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/gallery/GalleryStoreCard', () => ({ GalleryStoreCard: 'StoreCard' }));
vi.mock('@/data/mock', () => ({ formatPrice: (v: number) => `${v} ₺` }));
vi.mock('@/lib/errors', () => ({ errorMessage: (v: Error) => v.message }));
vi.mock('@/store/player', () => ({ usePlayerStore: (selector: (state: any) => unknown) => selector({ player: { gallery: s.gallery } }) }));
import { GalleryBuildingUpgrades } from './GalleryBuildingUpgrades';
vi.stubGlobal('React', React);
function nodes(value: any): any[] { return !value || typeof value !== 'object' ? [] : Array.isArray(value) ? value.flatMap(nodes) : [value, ...nodes(value.props?.children)]; }
function render(onOpenAnnex = vi.fn(), onPreviewBuilding = vi.fn()) { s.index = 0; s.refIndex = 0; return nodes(GalleryBuildingUpgrades({ onSelectVehicle: vi.fn(), onOpenAnnex, onToggleAnnex: vi.fn(), onPreviewBuilding })); }
function button(tree: any[], text: string) { return tree.find(v => v.type === 'Button' && nodes(v).some(n => n.type === 'Text' && n.props.children === text)); }
function floorReview(tree: any[]) { return tree.find(v => v.type === 'StoreCard' && v.props.title === '2 · İkinci kat'); }
beforeEach(() => {
  vi.clearAllMocks(); s.values = []; s.refs = []; s.gallery.benefits.tier = 2; s.gallery.ownedCustomizationIds = []; s.gallery.equippedCustomizationIds = [];
  s.query.mockReturnValue({ floorCount: 1, garageOwned: false, balance: 1_000_000, items: [{ kind: 'floor-2', title: 'İkinci kat', price: 750_000, owned: false, requirement: null }] });
});
it('requires review and explicit confirmation before sending a purchase', async () => {
  floorReview(render()).props.onAction();
  expect(s.purchase).not.toHaveBeenCalled();
  s.purchase.mockResolvedValue(true);
  await button(render(), 'Onayla ve satın al').props.onPress();
  await Promise.resolve();
  expect(s.purchase).toHaveBeenCalledExactlyOnceWith({ kind: 'floor-2' });
});
it('blocks double taps and native back during a pending purchase', async () => {
  let finish!: (value: boolean) => void;
  s.purchase.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  floorReview(render()).props.onAction();
  const confirm = button(render(), 'Onayla ve satın al');
  confirm.props.onPress(); confirm.props.onPress();
  const pending = render();
  pending.find(v => v.type === 'Modal').props.onRequestClose();
  expect(render().some(v => v.type === 'Modal')).toBe(true);
  expect(s.purchase).toHaveBeenCalledTimes(1);
  finish(true); await Promise.resolve(); await Promise.resolve();
  expect(render().some(v => v.type === 'Modal')).toBe(false);
});
it('disables purchases for missing prerequisites and insufficient balance', () => {
  const data = s.query(); data.items[0].requirement = 'annex';
  expect(floorReview(render()).props.actionDisabled).toBe(true);
  data.items[0].requirement = null; data.balance = 1;
  floorReview(render()).props.onAction();
  const confirm = button(render(), 'Yetersiz bakiye');
  expect(confirm.props.disabled).toBe(true);
  confirm.props.onPress(); expect(s.purchase).not.toHaveBeenCalled();
});
it('keeps errors visible and permits retry without closing confirmation', async () => {
  floorReview(render()).props.onAction();
  s.purchase.mockRejectedValue(new Error('Bağlantı kesildi'));
  button(render(), 'Onayla ve satın al').props.onPress();
  await Promise.resolve(); await Promise.resolve();
  const tree = render();
  expect(tree.some(v => v.type === 'Text' && v.props.children === 'Bağlantı kesildi')).toBe(true);
  expect(button(tree, 'Onayla ve satın al').props.disabled).toBe(false);
});
it('exposes the annex purchase entry before garage and respects tier lock', () => {
  const openAnnex = vi.fn();
  const annex = render(openAnnex).find(v => v.type === 'StoreCard' && v.props.title === '1 · Ek Sergi Binası');
  annex.props.onAction();
  expect(openAnnex).toHaveBeenCalledOnce();
  s.gallery.benefits.tier = 1;
  expect(render(openAnnex).find(v => v.type === 'StoreCard' && v.props.title === '1 · Ek Sergi Binası').props.actionDisabled).toBe(true);
});
it('renders building offers as the same store cards and opens visual previews', () => {
  const preview = vi.fn();
  const cards = render(vi.fn(), preview).filter(v => v.type === 'StoreCard');
  expect(cards.map(card => card.props.title)).toEqual(['1 · Ek Sergi Binası', '2 · İkinci kat']);
  expect(cards.every(card => card.props.price && card.props.actionLabel && card.props.onPreview)).toBe(true);
  cards[1].props.onPreview();
  expect(preview).toHaveBeenCalledExactlyOnceWith('floor-2');
});
