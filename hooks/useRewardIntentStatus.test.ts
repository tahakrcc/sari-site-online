import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ status: undefined as any, expiredAt: undefined as number | undefined, effect: undefined as any, query: vi.fn(), update: vi.fn() }));
vi.mock('react', () => ({
  useState: () => [s.expiredAt, (value: number) => { s.expiredAt = value; s.update(value); }],
  useEffect: (effect: unknown) => { s.effect = effect; },
}));
vi.mock('convex/react', () => ({ useQuery: (...args: unknown[]) => { s.query(...args); return s.status; } }));
import { getFunctionName } from 'convex/server';
import { useRewardIntentStatus } from './useRewardIntentStatus';
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); vi.clearAllMocks(); s.expiredAt = undefined; s.status = { state: 'pending', expiresAt: 900_000 }; });
afterEach(() => vi.useRealTimers());
it('keeps one stable live query and wakes only at the 15-minute expiry', () => {
  expect(useRewardIntentStatus('nonce')?.state).toBe('pending');
  const cleanup = s.effect();
  vi.advanceTimersByTime(899_999);
  expect(s.update).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(1);
  expect(s.query.mock.calls[0][1]).toEqual({ nonce: 'nonce' });
  vi.advanceTimersByTime(1);
  expect(s.update).toHaveBeenCalledExactlyOnceWith(900_000);
  expect(useRewardIntentStatus('nonce')?.state).toBe('expired');
  expect(s.query.mock.calls[1][1]).toEqual({ nonce: 'nonce' }); cleanup();
});
it('cancels expiry on completion and keeps a late completed result authoritative', () => {
  useRewardIntentStatus('nonce'); const cleanup = s.effect(); cleanup();
  s.status = { state: 'completed', expiresAt: 900_000 };
  vi.advanceTimersByTime(1_000_000);
  expect(useRewardIntentStatus('nonce')?.state).toBe('completed');
  expect(s.effect()).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
});
it('cleans up 1000 subscriptions without timer growth or late state updates', () => {
  for (let i = 0; i < 1000; i++) {
    useRewardIntentStatus(`nonce-${i}`); const cleanup = s.effect();
    expect(vi.getTimerCount()).toBe(1); cleanup();
  }
  vi.advanceTimersByTime(1_000_000);
  expect(vi.getTimerCount()).toBe(0); expect(s.update).not.toHaveBeenCalled();
});
it('skips absent intents and does not carry expiry into a new deadline', () => {
  s.status = undefined; useRewardIntentStatus();
  expect(s.query.mock.calls[0][1]).toBe('skip'); expect(s.effect()).toBeUndefined();
  s.expiredAt = 100; s.status = { state: 'pending', expiresAt: 200 };
  expect(useRewardIntentStatus('new')?.state).toBe('pending');
});
it('detects expiry immediately when reconnecting after a background pause', () => {
  vi.setSystemTime(900_001);
  expect(useRewardIntentStatus('nonce')?.state).toBe('expired');
  expect(s.effect()).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
});

it('uses the quiz-specific verification query without mixing promotion intents', () => {
  useRewardIntentStatus('quiz:nonce', 'quiz');
  expect(getFunctionName(s.query.mock.calls[0][0])).toBe('carQuizAds:intentStatus');
  useRewardIntentStatus('promotion');
  expect(getFunctionName(s.query.mock.calls[1][0])).toBe('ads:intentStatus');
});
