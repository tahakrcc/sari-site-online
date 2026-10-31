import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ effects: [] as Array<() => () => void>, copied: vi.fn(), clipboard: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useEffect: (effect: () => () => void) => state.effects.push(effect),
  useRef: (value: unknown) => ({ current: value }), useState: (value: unknown) => [value, state.copied],
}));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('convex/react', () => ({}));
vi.mock('expo-clipboard', () => ({ setStringAsync: state.clipboard }));
vi.mock('@/components/ui/AppIcon', () => ({ AppIcon: 'AppIcon' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('@/components/ui/PasswordRequirements', () => ({ PasswordRequirements: 'Requirements' }));
vi.mock('@/components/ui/keyboard-safe-layout', () => ({}));
vi.mock('@/lib/signupVerification', () => ({}));
import { RecoveryCodeCard } from './RecoveryCode';
vi.stubGlobal('React', React);
let dispose: () => void;
function mount() {
  const element = RecoveryCodeCard({ code: 'test-code' });
  dispose = state.effects.pop()?.() ?? (() => {});
  return element.props.children[1].props.onPress as () => Promise<void>;
}
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); state.clipboard.mockResolvedValue(undefined); });
afterEach(() => { dispose?.(); vi.useRealTimers(); });
it('keeps only one feedback timer after repeated taps and clears it on unmount', async () => {
  const copy = mount();
  for (let i = 0; i < 1000; i++) await copy();
  expect(vi.getTimerCount()).toBe(1);
  dispose();
  expect(vi.getTimerCount()).toBe(0);
  state.copied.mockClear(); vi.advanceTimersByTime(3000);
  expect(state.copied).not.toHaveBeenCalled();
});
it('does not recreate a timer when clipboard completes after unmount', async () => {
  let finish!: () => void;
  state.clipboard.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
  const copy = mount();
  const pending = copy(); dispose(); finish(); await pending;
  expect(vi.getTimerCount()).toBe(0);
  expect(state.copied).not.toHaveBeenCalled();
});
it('clears copied feedback two seconds after the most recent tap', async () => {
  const copy = mount(); await copy(); vi.advanceTimersByTime(1500); await copy();
  state.copied.mockClear(); vi.advanceTimersByTime(1500);
  expect(state.copied).not.toHaveBeenCalled();
  vi.advanceTimersByTime(500);
  expect(state.copied).toHaveBeenCalledExactlyOnceWith(false);
});
