import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ OS: 'ios', effects: [] as Array<() => () => void>, available: vi.fn(), level: vi.fn(), listen: vi.fn(), remove: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useEffect: (effect: () => () => void) => state.effects.push(effect), useState: (value: unknown) => [value, vi.fn()] }));
vi.mock('react-native', () => ({ Platform: state, View: 'View', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20 }) }));
vi.mock('expo-battery', () => ({ isAvailableAsync: state.available, getBatteryLevelAsync: state.level, addBatteryLevelListener: state.listen }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
import { SystemStatusBar } from './SystemStatusBar';
vi.stubGlobal('React', React);
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); state.OS = 'ios'; state.available.mockResolvedValue(true); state.level.mockResolvedValue(0.7); state.listen.mockReturnValue({ remove: state.remove }); });
afterEach(() => vi.useRealTimers());
function mount() {
  const element = SystemStatusBar();
  (element.type as () => unknown)();
  return state.effects.pop()!();
}
it.each(['available', 'level'] as const)('does not add a battery listener after unmount during %s', async stage => {
  let resolve!: (value: any) => void;
  state[stage].mockReturnValue(new Promise(done => { resolve = done; }));
  const cleanup = mount();
  await Promise.resolve();
  cleanup(); resolve(stage === 'available' ? true : 0.7);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  expect(state.listen).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it('removes the battery listener and clock after a normal mount', async () => {
  const cleanup = mount(); await Promise.resolve(); await Promise.resolve();
  expect(state.listen).toHaveBeenCalledOnce();
  cleanup(); expect(state.remove).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
});
it('Android spacer never starts the custom battery or clock effects', () => {
  state.OS = 'android'; expect(SystemStatusBar().type).toBe('View');
  expect(state.effects).toHaveLength(0); expect(state.available).not.toHaveBeenCalled();
});
