import { beforeEach, expect, it, vi } from 'vitest';
import { formatModelLoadMetrics, modelLoadMetricsSnapshot, recordSharedModelRequest, resetModelLoadMetrics, startModelTiming } from './modelLoadMetrics';
beforeEach(() => resetModelLoadMetrics());
it('separates file preparation from render readiness and counts each completion once', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  try {
    const download = startModelTiming('download'); recordSharedModelRequest();
    clock.mockReturnValue(350); download('success', 23_000_000); download('success', 23_000_000);
    const cache = startModelTiming('cache'); clock.mockReturnValue(355); cache('success');
    const viewer = startModelTiming('viewer'); clock.mockReturnValue(455); viewer('success'); viewer('error');
    const s = modelLoadMetricsSnapshot();
    expect(s.download).toMatchObject({ succeeded: 1, totalMs: 250, bytes: 23_000_000 });
    expect(s.cache).toMatchObject({ succeeded: 1, totalMs: 5, bytes: 0 });
    expect(s.viewer).toMatchObject({ succeeded: 1, totalMs: 100, failed: 0 });
    expect(s.sharedRequests).toBe(1);
  } finally { clock.mockRestore(); }
});
it('keeps failures and cancellation out of successful loading averages', () => {
  startModelTiming('download')('error', 123);
  startModelTiming('viewer')('cancelled');
  const s = modelLoadMetricsSnapshot();
  expect(s.download).toMatchObject({ failed: 1, succeeded: 0, bytes: 0, totalMs: 0 });
  expect(s.viewer).toMatchObject({ cancelled: 1, succeeded: 0 });
});
it('reset ignores old in-flight completions and snapshots cannot mutate live counters', () => {
  const old = startModelTiming('download'); resetModelLoadMetrics(); old('success', 100);
  const copy = modelLoadMetricsSnapshot(); copy.download.bytes = 999;
  expect(modelLoadMetricsSnapshot().download.bytes).toBe(0);
  expect(modelLoadMetricsSnapshot().download.started).toBe(0);
});
it('keeps a fixed-size summary for long sessions and labels the measurement scope', () => {
  for (let i = 0; i < 10_000; i++) startModelTiming('cache')('success');
  const json = JSON.stringify(modelLoadMetricsSnapshot());
  expect(json.length).toBeLessThan(800);
  expect(json).not.toContain('url'); expect(json).not.toContain('player');
  expect(formatModelLoadMetrics()).toContain('günlük sunucu trafiği değildir');
  expect(formatModelLoadMetrics()).toContain('Henüz ölçülmedi');
});
