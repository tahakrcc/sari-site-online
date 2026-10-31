export const DAILY_DUEL_MIN_LEVEL = 10;
export const DAILY_DUEL_REWARDED_VOTE_LIMIT = 5;
export const DAILY_DUEL_VOTE_CASH = 2_000;
export const DAILY_DUEL_VOTE_XP = 3;
export const DAILY_DUEL_MIN_VOTES = 3;

export const DAILY_DUEL_REWARDS = {
  winner: { cash: 40_000, xp: 60 },
  loser: { cash: 5_000, xp: 15 },
  tie: { cash: 20_000, xp: 30 },
  participation: { cash: 5_000, xp: 10 },
} as const;

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;
const SELECTION_OPENS_MINUTE = 22 * 60 + 5;

export type DailyDuelPhase = 'selection' | 'locked' | 'voting' | 'closed';

function dayParts(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return { year, month, day };
}

function nextDayKey(dayKey: string) {
  const { year, month, day } = dayParts(dayKey);
  return new Date(Date.UTC(year, month - 1, day) + DAY_MS).toISOString().slice(0, 10);
}

export function dailyDuelSchedule(now: number) {
  const istanbulNow = new Date(now + ISTANBUL_OFFSET_MS);
  const localDayKey = istanbulNow.toISOString().slice(0, 10);
  const minuteOfDay = istanbulNow.getUTCHours() * 60 + istanbulNow.getUTCMinutes();
  const selectingTomorrow = minuteOfDay >= SELECTION_OPENS_MINUTE;
  const dayKey = selectingTomorrow ? nextDayKey(localDayKey) : localDayKey;
  const { year, month, day } = dayParts(dayKey);
  const targetMidnight = Date.UTC(year, month - 1, day, -3, 0, 0, 0);
  const selectionOpensAt = targetMidnight - (1 * 60 + 55) * 60 * 1_000;
  const selectionClosesAt = targetMidnight;
  const matchesAt = targetMidnight + 5 * 60 * 1_000;
  const closesAt = targetMidnight + 22 * 60 * 60 * 1_000;
  const phase: DailyDuelPhase = selectingTomorrow
    ? 'selection'
    : now < matchesAt
      ? 'locked'
      : now < closesAt
        ? 'voting'
        : 'closed';
  return { dayKey, phase, selectionOpensAt, selectionClosesAt, matchesAt, closesAt };
}

export function dailyDuelWindow(now: number) {
  return dailyDuelSchedule(now);
}

export function dailyDuelQueryTime(now: number) {
  const schedule = dailyDuelSchedule(now);
  switch (schedule.phase) {
    case 'selection': return schedule.selectionOpensAt;
    case 'locked': return schedule.selectionClosesAt;
    case 'voting': return schedule.matchesAt;
    case 'closed': return schedule.closesAt;
  }
}

// Stable per viewer/day; split viewers across opposite ends of the feed so
// newly created matches are not always behind older matches for everyone.
export function dailyDuelFeedOrder(playerId: string, dayKey: string): 'asc' | 'desc' {
  let hash = 0;
  for (const character of `${playerId}:${dayKey}`) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  return (hash & 1) === 0 ? 'asc' : 'desc';
}
