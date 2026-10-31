import { describe, expect, it } from 'vitest';
import { activityReminders } from './activityReminders';

const votingTime = Date.UTC(2026, 9, 13, 9);
const closedTime = Date.UTC(2026, 9, 13, 20);
const availableQuiz = { ready: true, activeSessionId: null, runsStarted: 0, unlockedRuns: 1 };

describe('activity reminders', () => {
  it('counts each unfinished activity once', () => {
    expect(activityReminders(availableQuiz, { paidVotesRemaining: 4, hasVoteableMatch: true }, true, votingTime))
      .toEqual({ quizPending: true, duelPending: true, count: 2 });
    expect(activityReminders({ ...availableQuiz, activeSessionId: 'session' }, null, false, votingTime).count).toBe(1);
  });

  it('clears the quiz reminder when its available run is completed', () => {
    expect(activityReminders({ ...availableQuiz, runsStarted: 1 }, null, false, votingTime).quizPending).toBe(false);
    expect(activityReminders({ ...availableQuiz, ready: false }, null, false, votingTime).quizPending).toBe(false);
  });

  it('does not flag locked, spent, or closed duels', () => {
    expect(activityReminders(null, { paidVotesRemaining: 4, hasVoteableMatch: true }, false, votingTime).duelPending).toBe(false);
    expect(activityReminders(null, { paidVotesRemaining: 0, hasVoteableMatch: true }, true, votingTime).duelPending).toBe(false);
    expect(activityReminders(null, { paidVotesRemaining: 4, hasVoteableMatch: true }, true, closedTime).duelPending).toBe(false);
    expect(activityReminders(null, { paidVotesRemaining: 4, hasVoteableMatch: false }, true, votingTime).duelPending).toBe(false);
  });
});
