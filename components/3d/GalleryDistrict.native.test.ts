import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ effects: [] as Array<() => unknown> }));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useMemo: (calculate: () => unknown) => calculate(),
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, vi.fn()],
  useEffect: (effect: () => unknown) => { state.effects.push(effect); },
}));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/shared/galleryVisual', () => ({ galleryVisualPackage: () => ({ resources: [] }), galleryVisualState: () => ({}) }));
vi.mock('@/providers/NetworkStatusProvider', () => ({ useNetworkStatus: () => ({ status: 'offline' }) }));
vi.mock('./CachedModelWebView', () => ({ CachedModelWebView: 'CachedModelWebView' }));
vi.mock('./galleryDistrictScene', () => ({ galleryDistrictHtml: () => '<html />' }));

import { GalleryDistrict } from './GalleryDistrict.native';

beforeEach(() => { state.effects = []; });

it('waits for the first building before sending showcase cars to the 3D scene', () => {
  const injected = vi.fn();
  const tree = GalleryDistrict({
    galleries: [{ ownerId: 'owner', name: 'Galeri', logoText: 'G', tier: 1 }],
    cars: [{ index: 0, id: 'car', name: 'Araç', url: 'https://example.com/car.glb' }],
    selected: 0,
    onSelect: vi.fn(),
    onOpen: vi.fn(),
    onError: vi.fn(),
  });
  const viewer = tree.props.children[0];
  viewer.props.ref.current = { injectJavaScript: injected };
  for (const effect of state.effects) effect();
  expect(injected.mock.calls.some(([script]) => script.includes('updateCars'))).toBe(false);

  viewer.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
  expect(injected.mock.calls.some(([script]) => script.includes('updateCars'))).toBe(true);
});
