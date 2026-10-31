import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { DAILY_DUEL_MIN_LEVEL } from '@/shared/dailyDuels';
import { activityReminders } from '@/shared/activityReminders';

export function useActivityReminders(active: boolean, level: number, now: number) {
  const quiz = useQuery(api.carQuiz.status, active ? { now } : 'skip');
  const duelUnlocked = level >= DAILY_DUEL_MIN_LEVEL;
  const duel = useQuery(api.dailyDuels.shortcut, active && duelUnlocked ? { now } : 'skip');
  return { quiz, duel, duelUnlocked, ...activityReminders(quiz, duel, duelUnlocked, now) };
}
