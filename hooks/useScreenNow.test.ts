import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ focused: true, effects: [] as Array<() => (() => void) | void>, update: vi.fn() }));
vi.mock('react', () => ({ useEffect: (effect: () => (() => void) | void) => state.effects.push(effect), useState: (read: () => unknown) => [read(), state.update] }));
vi.mock('./useIsFocused', () => ({ useIsFocused: () => state.focused }));
import { useScreenNow } from './useScreenNow';
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });
it.each([200, 500, 1000, 10000, 60000])('pauses %sms screen clocks and catches up after focus', interval => {
  vi.useFakeTimers(); vi.setSystemTime(0);
  for (let i = 0; i < 100; i++) {
    state.focused = true; useScreenNow(interval); const cleanup = state.effects.pop()!()!;
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(interval);
    expect(state.update).toHaveBeenLastCalledWith(Date.now());
    cleanup(); state.focused = false; useScreenNow(interval);
    expect(state.effects.pop()!()).toBeUndefined();
    state.update.mockClear(); vi.advanceTimersByTime(interval * 3);
    expect(state.update).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
    state.focused = true; useScreenNow(interval); const resume = state.effects.pop()!()!;
    expect(state.update).toHaveBeenLastCalledWith(Date.now()); resume();
  }
});
it('does not schedule an inactive inspection even on a focused screen', () => {
  vi.useFakeTimers(); state.focused = true; useScreenNow(500, false);
  expect(state.effects.pop()!()).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
});
