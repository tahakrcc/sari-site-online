import { describe, expect, it } from 'vitest';

import {
  markStoreReviewAttempted,
  nextStoreReviewPromptState,
} from './store-review-policy';

describe('store review prompt policy', () => {
  it('waits for three launches, real engagement, and a settled tutorial', () => {
    const first = nextStoreReviewPromptState(null, '1.0.2', true, true);
    const second = nextStoreReviewPromptState(first.state, '1.0.2', true, true);
    const third = nextStoreReviewPromptState(second.state, '1.0.2', true, true);
    expect(first.shouldAttempt).toBe(false);
    expect(second.shouldAttempt).toBe(false);
    expect(third.shouldAttempt).toBe(true);
    expect(nextStoreReviewPromptState(second.state, '1.0.2', false, true).shouldAttempt).toBe(false);
    expect(nextStoreReviewPromptState(second.state, '1.0.2', true, false).shouldAttempt).toBe(false);
  });

  it('attempts at most once per app version', () => {
    const eligible = { launches: 7 };
    const attempted = markStoreReviewAttempted(eligible, '1.0.2');
    expect(nextStoreReviewPromptState(attempted, '1.0.2', true, true).shouldAttempt).toBe(false);
    expect(nextStoreReviewPromptState(attempted, '1.0.3', true, true).shouldAttempt).toBe(true);
  });
});
