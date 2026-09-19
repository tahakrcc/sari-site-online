import { describe, expect, it } from 'vitest';

import {
  WHEEL_PENDING_TURNS_PER_SECOND,
  wheelPendingTargetDegrees,
  wheelSegmentTickDelays,
} from './wheelSpin';

describe('wheel pending spin', () => {
  it('starts at the same fast pace as the result animation', () => {
    const start = 337.5;
    const oneSecondTarget = wheelPendingTargetDegrees(start, 1_000);

    expect((oneSecondTarget - start) / 360).toBe(WHEEL_PENDING_TURNS_PER_SECOND);
    expect(WHEEL_PENDING_TURNS_PER_SECOND).toBeGreaterThanOrEqual(6);
  });
});

describe('wheel segment sound timing', () => {
  it('schedules one sound for every segment boundary crossed by the pointer', () => {
    const delays = wheelSegmentTickDelays(337.5, 337.5 + 6 * 360 + 90, 45);

    expect(delays).toHaveLength(50);
    expect(delays[0]).toBeGreaterThanOrEqual(0);
    expect(delays.at(-1)).toBeLessThanOrEqual(4_350);
  });

  it('slows the sounds down as the wheel eases toward its result', () => {
    const delays = wheelSegmentTickDelays(337.5, 337.5 + 6 * 360, 45, 4_350, 0);
    const gaps = delays.slice(1).map((delay, index) => delay - delays[index]);

    expect(gaps.at(-1)!).toBeGreaterThan(gaps[0]);
  });

  it('does not stack the first fast segment sounds at the same moment', () => {
    const delays = wheelSegmentTickDelays(337.5, 337.5 + 6 * 360 + 90, 45);
    const gaps = delays.slice(1).map((delay, index) => delay - delays[index]);

    expect(delays[0]).toBeGreaterThanOrEqual(0);
    expect(Math.min(...gaps)).toBeGreaterThan(0);
  });
});
