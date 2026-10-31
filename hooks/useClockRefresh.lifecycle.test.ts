import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ effects: [] as Array<() => (() => void) | void>, updates: vi.fn() }));
vi.mock('react', () => ({
  useState: (read: () => unknown) => [read(), state.updates],
  useEffect: (effect: () => (() => void) | void) => state.effects.push(effect),
}));
import { useSecondNow, useMinuteNow } from './useClockRefresh';
let cleanup: Array<() => void> = [];
function mount(hook: () => unknown) {
  hook();
  cleanup.push(state.effects.pop()!()!);
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); state.updates.mockClear(); });
afterEach(() => { cleanup.forEach(fn => fn()); cleanup = []; vi.useRealTimers(); });
it('shares one timer for 1000 countdowns and releases it after the last subscriber', () => {
  for (let i = 0; i < 1000; i++) mount(useSecondNow);
  expect(vi.getTimerCount()).toBe(1);
  state.updates.mockClear();
  vi.advanceTimersByTime(1000);
  expect(state.updates).toHaveBeenCalledTimes(1000);
  expect(state.updates).toHaveBeenLastCalledWith(1000);
  cleanup.splice(0, 999).forEach(fn => { fn(); fn(); });
  expect(vi.getTimerCount()).toBe(1);
  cleanup.pop()!();
  expect(vi.getTimerCount()).toBe(0);
  state.updates.mockClear();
  vi.advanceTimersByTime(60000);
  expect(state.updates).not.toHaveBeenCalled();
});
it('separates second and minute clocks and refreshes immediately on remount', () => {
  mount(useSecondNow); mount(useMinuteNow); mount(useMinuteNow);
  expect(vi.getTimerCount()).toBe(2);
  cleanup.splice(0).forEach(fn => fn());
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(120000);
  mount(useMinuteNow);
  expect(state.updates).toHaveBeenLastCalledWith(2);
  expect(vi.getTimerCount()).toBe(1);
});
