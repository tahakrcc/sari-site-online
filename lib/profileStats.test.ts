import { describe, expect, it } from 'vitest';

import { followerCountForDisplay } from './profileStats';

describe('profile stats', () => {
  it('shows the persisted follower total without adding the current viewer again', () => {
    expect(followerCountForDisplay(10)).toBe(10);
  });

  it('never renders a negative or fractional follower total', () => {
    expect(followerCountForDisplay(-2)).toBe(0);
    expect(followerCountForDisplay(4.8)).toBe(4);
  });
});
