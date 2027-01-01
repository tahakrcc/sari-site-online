import { afterEach, expect, test, vi } from 'vitest';
import { scheduleDeadline } from './deadline';

afterEach(() => vi.useRealTimers());

test('does not refresh every second, fires once at expiry', () => {
  vi.useFakeTimers(); vi.setSystemTime(0);
  const reached = vi.fn();
  scheduleDeadline(60_000, reached);
  vi.advanceTimersByTime(59_999);
  expect(reached).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1);
  expect(reached).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test('an extended or unmounted session cancels its previous deadline', () => {
  vi.useFakeTimers(); vi.setSystemTime(0);
  const reached = vi.fn();
  const cancel = scheduleDeadline(1000, reached);
  cancel();
  vi.advanceTimersByTime(1000);
  expect(reached).not.toHaveBeenCalled();
  scheduleDeadline(Date.now() - 1, reached);
  expect(reached).toHaveBeenCalledOnce();
});

test('a backwards clock change rechecks instead of expiring the session early', () => {
  vi.useFakeTimers(); vi.setSystemTime(1000);
  const reached = vi.fn();
  scheduleDeadline(2000, reached);
  vi.setSystemTime(0);
  vi.advanceTimersByTime(1000);
  expect(reached).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(reached).toHaveBeenCalledOnce();
});

test('long deadlines do not overflow the platform timer', () => {
  vi.useFakeTimers(); vi.setSystemTime(0);
  const reached = vi.fn();
  const cancel = scheduleDeadline(3_000_000_000, reached);
  vi.advanceTimersByTime(2_147_483_647);
  expect(reached).not.toHaveBeenCalled();
  cancel();
  expect(vi.getTimerCount()).toBe(0);
});
