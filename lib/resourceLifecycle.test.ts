import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  OS: 'ios', currentState: 'active', sound: true,
  effects: [] as Array<() => (() => void) | void>,
  appListeners: new Set<(value: string) => void>(), settingsListeners: new Set<() => void>(),
  setActive: vi.fn(), release: vi.fn(async () => {}),
}));
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect: (effect: () => (() => void) | void) => { state.effects.push(effect); },
  useState: (initial: unknown) => [initial, vi.fn()],
  useRef: (initial: unknown) => ({ current: initial }),
}));
vi.mock('react-native', () => ({
  Platform: state,
  AppState: {
    get currentState() { return state.currentState; },
    addEventListener: (_name: string, callback: (value: string) => void) => {
      state.appListeners.add(callback); return { remove: () => state.appListeners.delete(callback) };
    },
  },
}));
vi.mock('@/store/settings', () => ({ useSettings: {
  getState: () => ({ sound: state.sound }),
  subscribe: (callback: () => void) => { state.settingsListeners.add(callback); return () => state.settingsListeners.delete(callback); },
} }));
vi.mock('@/lib/sound', () => ({ sfx: { setActive: state.setActive, release: state.release } }));
import { AppLifecycleProvider } from '../providers/AppLifecycleProvider';
vi.stubGlobal('React', React);
afterEach(() => { state.sound = true; state.currentState = 'active'; vi.clearAllMocks(); });

it.each(['android', 'ios'])('%s lifecycle cleans every subscription and disables background sound', platform => {
  state.OS = platform;
  for (let i = 0; i < 1000; i++) {
    AppLifecycleProvider({ children: null });
    const cleanup = state.effects.shift()!()!;
    expect(state.setActive).toHaveBeenLastCalledWith(true);
    state.sound = false;
    state.settingsListeners.forEach(notify => notify());
    expect(state.setActive).toHaveBeenLastCalledWith(false);
    state.sound = true;
    state.currentState = 'background';
    state.appListeners.forEach(notify => notify('background'));
    expect(state.setActive).toHaveBeenLastCalledWith(false);
    state.currentState = 'active';
    state.appListeners.forEach(notify => notify('active'));
    expect(state.setActive).toHaveBeenLastCalledWith(true);
    cleanup();
    expect(state.appListeners.size).toBe(0);
    expect(state.settingsListeners.size).toBe(0);
  }
  expect(state.release).toHaveBeenCalledTimes(1000);
});
