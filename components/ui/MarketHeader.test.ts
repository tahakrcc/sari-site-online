import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ focused: true, reduced: false, path: '/', effects: [] as Array<() => (() => void) | void>, repeat: vi.fn(), cancel: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useEffect: (effect: () => (() => void) | void) => state.effects.push(effect) }));
vi.mock('expo-router', () => ({ useIsFocused: () => state.focused, usePathname: () => state.path }));
vi.mock('@/lib/navigation', () => ({ useSafeRouter: () => ({ push: vi.fn() }), isRouteActive: (a: string, b: string) => a === b }));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable', StyleSheet: { create: (v: unknown) => v }, useWindowDimensions: () => ({ width: 400 }) }));
vi.mock('react-native-reanimated', () => ({ default: { View: 'AnimatedView' }, cancelAnimation: state.cancel, Easing: { bezier: vi.fn() }, ReduceMotion: { Never: 'never' }, useReducedMotion: () => state.reduced, useSharedValue: () => ({ set: vi.fn(), get: () => 0 }), useAnimatedStyle: (read: () => unknown) => read(), withRepeat: state.repeat, withTiming: vi.fn() }));
vi.mock('./LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('./AppIcon', () => ({ AppIcon: 'Icon' }));
vi.mock('./BrandMark', () => ({ BrandMark: 'Logo', BrandHeaderLogo: 'Logo' }));
vi.mock('@/hooks/api/useNotifications', () => ({ useUnreadNotificationCount: () => 0 }));
vi.mock('@/hooks/api/useDailyReward', () => ({ useDailyReward: () => null }));
vi.mock('@/hooks/api/useWeeklyMissions', () => ({ useWeeklyMissions: () => null }));
vi.mock('@/hooks/api/useDailyWheel', () => ({ useDailyWheel: () => null }));
vi.mock('@/hooks/useClockRefresh', () => ({ useMinuteNow: () => 0 }));
vi.mock('convex/react', () => ({ useQuery: () => null }));
import { MarketHeader } from './MarketHeader';
vi.stubGlobal('React', React);
function walk(value: any): any[] {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(walk);
  return [value, ...walk(value.props?.children)];
}
function mount() {
  const actions = walk(MarketHeader({})).find(el => el.type?.name === 'MarketHeaderActions');
  const store = walk(actions.type(actions.props)).find(el => el.type?.name === 'StoreHeaderAction');
  store.type(store.props); return state.effects.pop()!();
}
afterEach(() => { vi.clearAllMocks(); state.focused = true; state.reduced = false; state.path = '/'; });
it.each(['blurred', 'disabled', 'reduced'])('does not repeat the store animation when %s', mode => {
  state.focused = mode !== 'blurred'; state.path = mode === 'disabled' ? '/store' : '/'; state.reduced = mode === 'reduced';
  mount()?.(); expect(state.repeat).not.toHaveBeenCalled(); expect(state.cancel).toHaveBeenCalledOnce();
});
it('releases the animation at the end of each focused cycle', () => {
  for (let i = 0; i < 1000; i++) mount()?.();
  expect(state.repeat).toHaveBeenCalledTimes(1000); expect(state.cancel).toHaveBeenCalledTimes(2000);
});

it('does not truncate long screen titles to one line', () => {
  const title = 'Büyük yazıyla uzun bir ekran başlığı';
  const node = walk(MarketHeader({ title, compact: true })).find(el => el.props?.children === title);
  expect(node).toBeDefined();
  expect(node.props.numberOfLines).toBeUndefined();
});
