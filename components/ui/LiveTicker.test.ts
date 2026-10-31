import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  width: 224, setWidth: vi.fn(), focused: true, effects: [] as Array<() => (() => void) | void>,
  start: vi.fn(), stop: vi.fn(), timing: vi.fn(), value: vi.fn(),
}));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useEffect: (effect: () => (() => void) | void) => state.effects.push(effect),
  useState: () => [state.width, state.setWidth],
  useRef: (value: unknown) => ({ current: value }),
}));
vi.mock('@/hooks/useIsFocused', () => ({ useIsFocused: () => state.focused }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' }, View: 'View', Pressable: 'Pressable', StyleSheet: { create: (value: unknown) => value },
  Easing: { linear: 'linear' }, Animated: { View: 'AnimatedView',
    Value: class { setValue = state.value; }, timing: state.timing,
    loop: () => ({ start: state.start, stop: state.stop }),
  },
}));
import { LiveTicker } from './LiveTicker';
vi.stubGlobal('React', React);
afterEach(() => { vi.clearAllMocks(); state.focused = true; state.width = 224; state.effects = []; });
const items = [0, 1].map(id => ({ id: String(id), label: 'brand', price: 100, changePercent: 1, path: '/market' }));
function render() {
  LiveTicker({ items, onPressLabel: () => {}, onPressItem: () => {} });
  return state.effects.pop()!();
}
it('does not animate a mounted screen that has lost focus', () => {
  state.focused = false;
  const cleanup = render();
  cleanup?.();
  expect(state.start).not.toHaveBeenCalled();
});
it('starts and stops one animation per focus cycle without holding an interaction', () => {
  for (let i = 0; i < 1000; i++) {
    state.focused = true; render()?.();
    state.focused = false; render()?.();
  }
  expect(state.start).toHaveBeenCalledTimes(1000);
  expect(state.stop).toHaveBeenCalledTimes(1000);
  expect(state.timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ isInteraction: false }));
});

it('uses the measured width and stops the previous animation before resizing', () => {
  state.width = 312;
  const cleanup = render();
  expect(state.timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: -312 }));
  cleanup?.();
  state.width = 487;
  render()?.();
  expect(state.timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: -487, duration: 487 / 45 * 1000 }));
});
it('waits for content measurement rather than guessing text widths', () => {
  state.width = 0; render()?.();
  expect(state.start).not.toHaveBeenCalled();
});
it('measures one complete copy and leaves item width and height flexible', () => {
  const tree = LiveTicker({ items, onPressLabel: () => {}, onPressItem: () => {} });
  function nodes(n: any): any[] { return !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)]; }
  const all = nodes(tree);
  const measured = all.filter(n => n.props?.onLayout);
  expect(measured).toHaveLength(1);
  measured[0].props.onLayout({ nativeEvent: { layout: { width: 600 } } });
  expect(state.setWidth).toHaveBeenCalledWith(600);
  const item = all.find(n => n.props?.accessibilityLabel === 'brand endeksini aç');
  expect(item.props.style.width).toBeUndefined();
  expect(item.props.style.height).toBeUndefined();
  expect(all.filter(n => n.props?.accessibilityElementsHidden === true)).toHaveLength(1);
});
