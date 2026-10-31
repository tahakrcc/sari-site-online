import { useEffect, useState } from 'react';

const SECOND = 1_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// List rows share one scheduler per cadence. Activity effect cleanup removes
// subscribers in the background; the final subscriber also releases the timer.
const clocks = new Map<number, { listeners: Set<() => void>; timer: ReturnType<typeof setInterval> }>();
function subscribeClock(intervalMs: number, refresh: () => void) {
  let clock = clocks.get(intervalMs);
  if (!clock) {
    const listeners = new Set<() => void>();
    clock = { listeners, timer: setInterval(() => listeners.forEach(notify => notify()), intervalMs) };
    clocks.set(intervalMs, clock);
  }
  clock.listeners.add(refresh);
  return () => {
    if (!clock.listeners.delete(refresh)) return;
    if (!clock.listeners.size) {
      clearInterval(clock.timer);
      clocks.delete(intervalMs);
    }
  };
}

function useClockValue<T>(read: () => T, intervalMs: number, enabled = true): T {
  const [value, setValue] = useState(read);

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setValue(read());
    refresh();
    return subscribeClock(intervalMs, refresh);
  }, [enabled, intervalMs, read]);

  return value;
}

export const utcDayKeyAt = (nowMs: number) => new Date(nowMs).toISOString().slice(0, 10);
export const utcWeekKeyAt = (nowMs: number) => {
  const now = new Date(nowMs);
  const weekday = now.getUTCDay() || 7;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (weekday - 1) * DAY;
  return start;
};
export const minuteKeyAt = (nowMs: number) => Math.floor(nowMs / MINUTE);

// İstanbul (UTC+3) haftası: convex/lib/weeklyLeaderboard.ts istanbulWeekWindow ile aynı
// hesap. Hafta sınırı Pazartesi 00:00 İstanbul'da devrilir; liderlik sorgusu bu anahtar
// değişince yeniden abone olur (haftada bir kez → thundering herd yok).
const ISTANBUL_UTC_OFFSET = 3 * 60 * MINUTE;
export const istanbulWeekKeyAt = (nowMs: number) => {
  const local = new Date(nowMs + ISTANBUL_UTC_OFFSET);
  const weekday = local.getUTCDay() || 7;
  const localMondayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - (weekday - 1) * DAY;
  return Math.floor(localMondayStart / (7 * DAY));
};

const utcDayKey = () => utcDayKeyAt(Date.now());
const utcWeekKey = () => utcWeekKeyAt(Date.now());
const istanbulWeekKey = () => istanbulWeekKeyAt(Date.now());
const minuteKey = () => minuteKeyAt(Date.now());
const secondNow = () => Date.now();
const istanbulDayIndex = () => Math.floor((Date.now() + 3 * 60 * MINUTE) / DAY);

export function useUtcDayRefreshKey() {
  return useClockValue(utcDayKey, MINUTE);
}

export function useIstanbulDayRefreshKey() {
  return useClockValue(istanbulDayIndex, MINUTE);
}

export function useUtcWeekRefreshKey() {
  return useClockValue(utcWeekKey, MINUTE);
}

export function useIstanbulWeekRefreshKey() {
  return useClockValue(istanbulWeekKey, MINUTE);
}

export function useMinuteRefreshKey(enabled = true) {
  return useClockValue(minuteKey, MINUTE, enabled);
}

export function useMinuteNow(enabled = true) {
  return useMinuteRefreshKey(enabled) * MINUTE;
}

export function useSecondNow() {
  return useClockValue(secondNow, SECOND);
}

export function useClockNow(intervalMs: number, enabled = true) {
  return useClockValue(secondNow, intervalMs, enabled);
}
