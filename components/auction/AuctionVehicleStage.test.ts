import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ slot: 0, refSlot: 0, values: [] as any[], refs: [] as any[], effects: [] as any[], url: 'model-a' }));
vi.mock('react', async () => ({ ...await vi.importActual('react'),
  useState: (initial: any) => { const i = s.slot++; if (!(i in s.values)) s.values[i] = initial; return [s.values[i], (value: any) => { s.values[i] = value; }]; },
  useRef: (initial: any) => { const i = s.refSlot++; return s.refs[i] ??= { current: initial }; },
  useEffect: (effect: any) => { s.effects.push(effect); },
}));
vi.mock('react-native', () => ({ View: 'View', StyleSheet: { create: (x: any) => x } }));
vi.mock('expo-image', () => ({ Image: 'Image' }));
vi.mock('@/hooks/useVehicleModel', () => ({ useModelUrl: () => s.url }));
vi.mock('@/components/3d/WebViewVehicleViewer', () => ({ WebViewVehicleViewer: 'Viewer' }));
vi.mock('@/components/3d/VehicleCanvas', () => ({ VehicleCanvas: 'Viewer' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
import { AuctionVehicleStage as Native } from './AuctionVehicleStage.native';
import { AuctionVehicleStage as Web } from './AuctionVehicleStage';
vi.stubGlobal('React', React);
beforeEach(() => { vi.useFakeTimers(); s.slot = 0; s.refSlot = 0; s.values = []; s.refs = []; s.effects = []; s.url = 'model-a'; });
afterEach(() => vi.useRealTimers());
describe.each([['native', Native], ['web', Web]] as const)('%s auction loading', (_, Stage) => {
  const render = () => { s.slot = 0; s.refSlot = 0; return Stage({ title: 'Car', model3d: 'aurin-a4', photoUrl: 'photo' }); };
  const viewer = (tree: any) => tree.props.children.find((n: any) => n?.type === 'Viewer');
  it('keeps a successfully loaded model beyond the deadline', () => {
    const tree = render(); s.effects[0]();
    const props = viewer(tree).props;
    if (props.onLoadState) props.onLoadState(true); else props.onReady();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20000);
    expect(viewer(render())).toBeDefined(); expect(s.values).toEqual([true, false]);
  });
  it('falls back for real timeouts and clears the old timer when the URL changes', () => {
    render(); const cleanup = s.effects[0]();
    cleanup(); expect(vi.getTimerCount()).toBe(0);
    s.url = 'model-b'; render(); const dispose = s.effects.at(-1)();
    vi.advanceTimersByTime(10000);
    expect(viewer(render())).toBeUndefined();
    dispose(); expect(vi.getTimerCount()).toBe(0);
  });
});
