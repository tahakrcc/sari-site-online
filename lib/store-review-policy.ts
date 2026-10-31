export type StoreReviewPromptState = {
  launches: number;
  attemptedVersion?: string;
};

export const STORE_REVIEW_MIN_LAUNCHES = 3;

export function nextStoreReviewPromptState(
  previous: StoreReviewPromptState | null,
  version: string,
  engaged: boolean,
  tutorialSettled: boolean,
) {
  const state: StoreReviewPromptState = {
    launches: Math.max(0, previous?.launches ?? 0) + 1,
    attemptedVersion: previous?.attemptedVersion,
  };
  return {
    state,
    shouldAttempt: engaged
      && tutorialSettled
      && state.launches >= STORE_REVIEW_MIN_LAUNCHES
      && state.attemptedVersion !== version,
  };
}

export function markStoreReviewAttempted(state: StoreReviewPromptState, version: string) {
  return { ...state, attemptedVersion: version };
}
