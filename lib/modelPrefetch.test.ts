import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ acquire: vi.fn(), release: vi.fn() }));
vi.mock('./modelFileSource', () => ({ acquireModelFile: s.acquire }));
import { scheduleModelPrefetch } from './modelPrefetch';
beforeEach(() => { vi.useFakeTimers(); s.release.mockReset(); s.acquire.mockReset().mockResolvedValue({ uri: 'file:///model', release: s.release }); });
afterEach(() => vi.useRealTimers());
it('closing before the delay starts no speculative download', async () => {
  const stop = scheduleModelPrefetch('https://next'); stop(); await vi.runAllTimersAsync(); expect(s.acquire).not.toHaveBeenCalled();
});
it('prepares only the supplied next model and releases it on question change', async () => {
  const stop = scheduleModelPrefetch('https://next'); await vi.advanceTimersByTimeAsync(300);
  expect(s.acquire).toHaveBeenCalledExactlyOnceWith('https://next'); expect(s.release).not.toHaveBeenCalled();
  stop(); stop(); expect(s.release).toHaveBeenCalledOnce();
});
it('releases an in-flight download completing after screen exit', async () => {
  let finish!: (source: unknown) => void; s.acquire.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const stop = scheduleModelPrefetch('https://next'); await vi.advanceTimersByTimeAsync(300); stop();
  finish({ uri: 'file:///model', release: s.release }); await Promise.resolve(); expect(s.release).toHaveBeenCalledOnce();
});
