import { describe, expect, it } from 'vitest';

import { istanbulWeekKeyAt, minuteKeyAt, utcDayKeyAt, utcWeekKeyAt } from './useClockRefresh';
import { istanbulWeekWindow } from '@/convex/lib/weeklyLeaderboard';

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

  it('İstanbul hafta anahtarı sunucu istanbulWeekWindow.weekKey ile birebir eşleşir', () => {
    // Çeşitli anlar: hafta ortası, İstanbul pazartesi sınırı hemen öncesi/sonrası.
    for (const ms of [Date.UTC(2026, 8, 19, 12, 0, 0), Date.UTC(2026, 8, 20, 20, 59, 0), Date.UTC(2026, 8, 20, 21, 1, 0)]) {
      expect(istanbulWeekKeyAt(ms)).toBe(istanbulWeekWindow(ms).weekKey);
    }
  });
});
