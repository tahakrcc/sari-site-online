import { useEffect, useState } from 'react';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function useClockValue<T>(read: () => T, intervalMs: number): T {
  const [value, setValue] = useState(read);

  useEffect(() => {
    const refresh = () => setValue(read());
    refresh();
    const timer = setInterval(refresh, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, read]);

  return value;
}

const utcDayKey = () => new Date().toISOString().slice(0, 10);
const utcWeekKey = () => {
  const now = new Date();
  const weekday = now.getUTCDay() || 7;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (weekday - 1) * DAY;
  return start;
};
const minuteKey = () => Math.floor(Date.now() / MINUTE);

export function useUtcDayRefreshKey() {
  return useClockValue(utcDayKey, MINUTE);
}

export function useUtcWeekRefreshKey() {
  return useClockValue(utcWeekKey, MINUTE);
}

export function useMinuteRefreshKey() {
  return useClockValue(minuteKey, MINUTE);
}

export function useMinuteNow() {
  return useMinuteRefreshKey() * MINUTE;
}
