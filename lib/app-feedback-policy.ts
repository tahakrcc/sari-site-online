export type AppFeedbackReminderState = {
  launches: number;
  lastDismissedAt?: number;
};

export const APP_FEEDBACK_MIN_LAUNCHES = 3;
export const APP_FEEDBACK_REMINDER_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1_000;

export function nextAppFeedbackReminderState(
  previous: AppFeedbackReminderState | null,
  submitted: boolean,
  engaged: boolean,
  tutorialSettled: boolean,
  now = Date.now(),
) {
  const state: AppFeedbackReminderState = {
    ...previous,
    launches: Math.max(0, previous?.launches ?? 0) + 1,
  };
  const cooldownFinished = !state.lastDismissedAt
    || now - state.lastDismissedAt >= APP_FEEDBACK_REMINDER_COOLDOWN_MS;
  return {
    state,
    shouldShow: !submitted
      && engaged
      && tutorialSettled
      && state.launches >= APP_FEEDBACK_MIN_LAUNCHES
      && cooldownFinished,
  };
}

export function markAppFeedbackReminderDismissed(state: AppFeedbackReminderState, now = Date.now()) {
  return { ...state, lastDismissedAt: now };
}
