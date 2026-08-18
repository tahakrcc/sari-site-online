const DAY = 24 * 60 * 60 * 1000;

// Sunucu tarafındaki günlük haklar UTC takvim gününde sıfırlanır.
export function calendarDayKey(nowMs: number) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

// Ardışık gerçek gün kontrolü için Unix epoch'tan itibaren gün numarası.
export function calendarDayIndex(nowMs: number) {
  return Math.floor(nowMs / DAY);
}

// Pazartesi 00:00 UTC – sonraki Pazartesi 00:00 UTC.
export function calendarWeekWindow(nowMs: number) {
  const date = new Date(nowMs);
  const weekday = date.getUTCDay() || 7;
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - (weekday - 1) * DAY;
  return {
    weekKey: Math.floor(start / (7 * DAY)),
    start,
    end: start + 7 * DAY,
  };
}
