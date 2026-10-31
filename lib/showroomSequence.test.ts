import { describe, expect, it } from 'vitest';
import { showroomSequence } from './showroomSequence';

describe('showroom purchase sequence', () => {
  it('preloaded models celebrate immediately; others prepare during the garage transition', () => {
    expect(showroomSequence('preloading', { type: 'start', ready: true })).toBe('revealed');
    expect(showroomSequence('preloading', { type: 'start', ready: false })).toBe('waiting');
    expect(showroomSequence('waiting', { type: 'ready' })).toBe('revealed');
  });
  it('late readiness cannot replace the fallback screen', () => {
    const timedOut = showroomSequence('waiting', { type: 'timeout' });
    expect(timedOut).toBe('fallback');
    expect(showroomSequence(timedOut, { type: 'ready' })).toBe('fallback');
    expect(showroomSequence(timedOut, { type: 'start', ready: true })).toBe('fallback');
  });
  it('missing or broken models preserve a success receipt until continued', () => {
    expect(showroomSequence('preloading', { type: 'start', ready: false, unavailable: true })).toBe('fallback');
    for (const phase of ['waiting', 'revealed'] as const) {
      expect(showroomSequence(phase, { type: 'unavailable' })).toBe('fallback');
    }
    expect(showroomSequence('fallback', { type: 'timeout' })).toBe('fallback');
    expect(showroomSequence('closing', { type: 'unavailable' })).toBe('closing');
    expect(showroomSequence('done', { type: 'unavailable' })).toBe('done');
  });
  it('loading alone cannot start a celebration; readiness timeout cannot stop a playing scene', () => {
    expect(showroomSequence('preloading', { type: 'ready' })).toBe('preloading');
    expect(showroomSequence('revealed', { type: 'timeout' })).toBe('revealed');
  });
  it('skip or backgrounding ends any phase and cannot replay', () => {
    for (const phase of ['waiting', 'revealed', 'fallback'] as const) {
      const closing = showroomSequence(phase, { type: 'finish' });
      expect(closing).toBe('closing');
      expect(showroomSequence(closing, { type: 'ready' })).toBe('closing');
      expect(showroomSequence(closing, { type: 'start', ready: true })).toBe('closing');
      const finished = showroomSequence(closing, { type: 'closed' });
      expect(finished).toBe('done');
      expect(showroomSequence(finished, { type: 'start', ready: true })).toBe('done');
    }
    expect(showroomSequence('preloading', { type: 'finish' })).toBe('done');
  });
});
