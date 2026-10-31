vi.mock('../3d/CachedModelWebView', () => ({ CachedModelWebView: 'WebView' }));
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ active: true, values: [] as unknown[], slot: 0, setters: [] as ReturnType<typeof vi.fn>[], effects: [] as (() => void | (() => void))[], prefetch: vi.fn(), cancelPrefetch: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: unknown) => { const slot = s.slot++; const setter = vi.fn(); s.setters[slot] = setter; return [slot in s.values ? s.values[slot] : initial, setter]; },
  useMemo: (fn: () => unknown) => fn(), useEffect: (fn: () => void) => s.effects.push(fn),
}));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Button', ActivityIndicator: 'Spinner', StyleSheet: { create: (x: unknown) => x } }));
vi.mock('react-native-webview', () => ({ WebView: 'WebView' }));
vi.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => s.active }));
vi.mock('@/hooks/useVehicleModel', () => ({ useVehicleModelUrls: () => ['https://example.com/a.glb', 'https://example.com/b.glb', 'https://example.com/c.glb', 'https://example.com/d.glb'] }));
vi.mock('@/lib/modelPrefetch', () => ({ scheduleModelPrefetch: s.prefetch }));
vi.mock('@/data/catalog', () => ({
  vehicleModelSlug: (brand: string, model: string) => `${brand}-${model}`,
  vehicleCatalog: [
    { name: 'A', models: [{ name: '1', category: 'motorcycle' }] },
    { name: 'B', models: [{ name: '2', category: 'marine' }] },
  ],
}));
vi.mock('@/components/3d/generated/webViewVendorScripts', () => ({ MODEL_VIEWER_SCRIPT: '' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
import { Duel3DComparison } from './Duel3DComparison.native';
vi.stubGlobal('React', React);
const props = { left: { brand: 'A', model: '1' }, right: { brand: 'B', model: '2' } };
const nodes = (node: any): any[] => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
beforeEach(() => { s.active = true; s.values = []; s.slot = 0; s.setters = []; s.effects = []; s.prefetch.mockReset().mockReturnValue(s.cancelPrefetch); s.cancelPrefetch.mockReset(); vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());
it('unmounts the model subtree when the screen is inactive', () => {
  s.active = false;
  expect(Duel3DComparison(props).type).toBe('View');
});
it('uses a fresh viewer state after changing cars or retrying', () => {
  const first = Duel3DComparison(props);
  const retrySetter = s.setters[0];
  s.slot = 0;
  expect(Duel3DComparison({ ...props, left: { brand: 'C', model: '3' } }).key).not.toBe(first.key);
  first.props.onRetry();
  const update = retrySetter.mock.calls[0][0];
  expect(update(0)).toBe(1);
  s.slot = 0; s.values[0] = 1;
  expect(Duel3DComparison(props).key).not.toBe(first.key);
});
it('times out stalled models and cleans the timer on unmount', () => {
  const wrapper = Duel3DComparison(props);
  s.slot = 0; s.effects = [];
  (wrapper.type as any)(wrapper.props);
  const cleanup = s.effects[0]();
  vi.advanceTimersByTime(30_000);
  expect(s.setters[0]).toHaveBeenCalledWith(true);
  if (cleanup) cleanup();
  expect(vi.getTimerCount()).toBe(0);
});
it('accepts READY and exposes retry after errors', () => {
  const wrapper = Duel3DComparison(props);
  s.slot = 0;
  const tree = nodes((wrapper.type as any)(wrapper.props));
  tree.find(n => n.type === 'WebView').props.onMessage({ nativeEvent: { data: 'READY' } });
  expect(s.setters[1]).toHaveBeenCalledWith(true);
  s.slot = 0; s.values[0] = true;
  expect(nodes((wrapper.type as any)(wrapper.props)).some(n => n.type === 'Button')).toBe(true);
});
it('uses a common camera distance and category-aware dimensions in the comparison', () => {
  const wrapper = Duel3DComparison(props);
  s.slot = 0;
  const tree = nodes((wrapper.type as any)(wrapper.props));
  const html = tree.find(n => n.type === 'WebView').props.source.html as string;
  expect(html).toContain('camera-orbit="-34deg 76deg 14m"');
  expect(html).toContain('"motorcycle","marine"');
  expect(html).toContain('maxHeight/(dimensions.y||1)');
});
it('prefetches only the next matchup after the visible models are ready and releases on exit', () => {
  const next = { left: { brand: 'C', model: '3' }, right: { brand: 'D', model: '4' } };
  let wrapper = Duel3DComparison({ ...props, next });
  s.slot = 0; s.effects = [];
  (wrapper.type as any)(wrapper.props);
  expect(s.effects[1]()).toBeUndefined();
  expect(s.prefetch).not.toHaveBeenCalled();

  s.slot = 0; s.effects = []; s.values[1] = true;
  wrapper = Duel3DComparison({ ...props, next });
  s.slot = 0;
  (wrapper.type as any)(wrapper.props);
  const cleanup = s.effects[1]();
  expect(s.prefetch.mock.calls.map(([url]) => url)).toEqual(['https://example.com/c.glb', 'https://example.com/d.glb']);
  cleanup?.();
  expect(s.cancelPrefetch).toHaveBeenCalledTimes(2);
});
