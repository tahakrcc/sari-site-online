import { describe, expect, it } from 'vitest';

import { calendarDayIndex, calendarDayKey, calendarWeekWindow } from './calendar';

describe('real calendar helpers', () => {
  it('changes the day only at real UTC midnight', () => {
    const beforeMidnight = Date.UTC(2026, 7, 14, 23, 59, 59);
    const afterMidnight = Date.UTC(2026, 7, 15, 0, 0, 0);

    expect(calendarDayKey(beforeMidnight)).toBe('2026-08-14');
    expect(calendarDayKey(afterMidnight)).toBe('2026-08-15');
    expect(calendarDayIndex(afterMidnight) - calendarDayIndex(beforeMidnight)).toBe(1);
  });

  it('uses a seven-day Monday-to-Monday week', () => {
    const now = Date.UTC(2026, 7, 14, 12);
    const week = calendarWeekWindow(now);

    expect(new Date(week.start).toISOString()).toBe('2026-08-10T00:00:00.000Z');
    expect(new Date(week.end).toISOString()).toBe('2026-08-17T00:00:00.000Z');
    expect(week.end - week.start).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
