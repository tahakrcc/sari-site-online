import { afterEach, expect, it, vi } from 'vitest';
const effects = vi.hoisted(() => [] as Array<() => () => void>);
vi.mock('react', () => ({ useRef: (current: unknown) => ({ current }), useCallback: (fn: unknown) => fn, useEffect: (fn: () => () => void) => effects.push(fn) }));
import { useAnimationFrameCallback } from './useAnimationFrameCallback';
afterEach(() => vi.unstubAllGlobals());
it('coalesces 1000 requests, uses the last arguments, and releases work on unmount', () => {
  const pending = new Map<number, () => void>(); let id = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { pending.set(++id, fn); return id; });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => pending.delete(key));
  const apply = vi.fn(); const schedule = useAnimationFrameCallback(apply); const cleanup = effects.pop()!();
  for (let i = 0; i < 1000; i++) schedule(i);
  expect(pending.size).toBe(1); expect(apply).not.toHaveBeenCalled();
  const fn = [...pending.values()][0]; pending.clear(); fn();
  expect(apply).toHaveBeenCalledExactlyOnceWith(999);
  schedule('next'); cleanup(); expect(pending.size).toBe(0);
  schedule('after-unmount'); expect(pending.size).toBe(0);
});
it('allows scheduling again when an Activity effect reconnects', () => {
  const request = vi.fn(() => 1); vi.stubGlobal('requestAnimationFrame', request); vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const schedule = useAnimationFrameCallback(vi.fn()); const connect = effects.pop()!;
  connect()(); schedule(); expect(request).not.toHaveBeenCalled();
  const cleanup = connect(); schedule(); expect(request).toHaveBeenCalledOnce(); cleanup();
});
