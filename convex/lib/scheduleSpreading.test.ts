import { expect, it } from 'vitest';
import { scheduledDelayMs } from './scheduleSpreading';

it('spreads jobs with the same deadline into a stable bounded window', () => {
  const delays = Array.from({ length: 100 }, (_, index) => scheduledDelayMs(`match-${index}`, 30_000));
  expect(delays.every((delay) => delay >= 0 && delay < 30_000)).toBe(true);
  expect(new Set(delays).size).toBeGreaterThan(90);
  expect(scheduledDelayMs('match-1', 30_000)).toBe(delays[1]);
});
