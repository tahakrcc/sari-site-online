import { dailyDuelSchedule } from './dailyDuels';

type QuizStatus = {
  ready: boolean;
  activeSessionId: string | null;
  runsStarted: number;
  unlockedRuns: number;
};

type DuelShortcut = { paidVotesRemaining: number; hasVoteableMatch: boolean };

export function activityReminders(
  quiz: QuizStatus | null | undefined,
  duel: DuelShortcut | null | undefined,
  duelUnlocked: boolean,
  now: number,
) {
  const quizPending = Boolean(quiz?.activeSessionId)
    || Boolean(quiz?.ready && quiz.runsStarted < quiz.unlockedRuns);
  const duelPending = duelUnlocked && dailyDuelSchedule(now).phase === 'voting'
    && Boolean(duel && duel.paidVotesRemaining > 0 && duel.hasVoteableMatch);
  return { quizPending, duelPending, count: Number(quizPending) + Number(duelPending) };
}


