// Haftalık yarışma penceresi (Pazartesi 00:00 – Pazartesi 00:00, UTC).
export function getContestWeek(nowMs: number) {
  const date = new Date(nowMs);
  const day = date.getUTCDay() || 7;
  const starts = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  starts.setUTCDate(starts.getUTCDate() - day + 1);
  const ends = new Date(starts);
  ends.setUTCDate(ends.getUTCDate() + 7);
  const weekKey = `${starts.getUTCFullYear()}-${String(starts.getUTCMonth() + 1).padStart(2, '0')}-${String(starts.getUTCDate()).padStart(2, '0')}`;
  return { weekKey, startsAt: starts.getTime(), endsAt: ends.getTime() };
}
