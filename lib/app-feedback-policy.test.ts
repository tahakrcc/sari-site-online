import { describe, expect, it } from 'vitest';

import {
  APP_FEEDBACK_REMINDER_COOLDOWN_MS,
  markAppFeedbackReminderDismissed,
  nextAppFeedbackReminderState,
} from './app-feedback-policy';

describe('app feedback reminder policy', () => {
  it('waits for three launches, engagement and settled tutorial', () => {
    const first = nextAppFeedbackReminderState(null, false, true, true, 1);
    const second = nextAppFeedbackReminderState(first.state, false, true, true, 2);
    const third = nextAppFeedbackReminderState(second.state, false, true, true, 3);
    expect(first.shouldShow).toBe(false);
    expect(second.shouldShow).toBe(false);
    expect(third.shouldShow).toBe(true);
    expect(nextAppFeedbackReminderState(second.state, false, false, true, 3).shouldShow).toBe(false);
    expect(nextAppFeedbackReminderState(second.state, false, true, false, 3).shouldShow).toBe(false);
  });

  it('does not remind after submission and observes a seven day dismissal cooldown', () => {
    const eligible = { launches: 4 };
    expect(nextAppFeedbackReminderState(eligible, true, true, true, 10).shouldShow).toBe(false);
    const dismissed = markAppFeedbackReminderDismissed(eligible, 100);
    expect(nextAppFeedbackReminderState(dismissed, false, true, true, 100 + APP_FEEDBACK_REMINDER_COOLDOWN_MS - 1).shouldShow).toBe(false);
    expect(nextAppFeedbackReminderState(dismissed, false, true, true, 100 + APP_FEEDBACK_REMINDER_COOLDOWN_MS).shouldShow).toBe(true);
  });
});
