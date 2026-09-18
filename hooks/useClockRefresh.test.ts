import { describe, expect, it } from 'vitest';

import { minuteKeyAt, utcDayKeyAt, utcWeekKeyAt } from './useClockRefresh';

describe('istemci takvim yenileme anahtarları', () => {
  it('UTC gece yarısında günlük anahtarı değiştirir', () => {
    expect(utcDayKeyAt(Date.UTC(2026, 7, 26, 23, 59, 59))).toBe('2026-08-26');
    expect(utcDayKeyAt(Date.UTC(2026, 7, 27, 0, 0, 0))).toBe('2026-08-27');
  });

  it('haftalık anahtarı yalnızca pazartesi 00:00 UTC sınırında değiştirir', () => {
    const sunday = utcWeekKeyAt(Date.UTC(2026, 7, 30, 23, 59, 59));
    const monday = utcWeekKeyAt(Date.UTC(2026, 7, 31, 0, 0, 0));
    expect(monday - sunday).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('promosyon görünümü için dakika anahtarını ilerletir', () => {
    expect(minuteKeyAt(119_999)).toBe(1);
    expect(minuteKeyAt(120_000)).toBe(2);
  });
});
