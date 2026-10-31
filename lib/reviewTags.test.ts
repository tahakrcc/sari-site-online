import { describe, expect, it } from 'vitest';
import { normalizeReviewTags, reviewTagsForRating } from '../shared/reviewTags';

describe('rating-specific review tags', () => {
  it.each([1, 2, 3, 4, 5])('offers tags for %s stars', (rating) => {
    expect(reviewTagsForRating(rating)).toHaveLength(4);
  });
  it('clears incompatible choices on rating changes, retaining valid choices', () => {
    expect(normalizeReviewTags(1, ['reliable', 'poor_communication'])).toEqual(['poor_communication']);
    expect(normalizeReviewTags(3, ['poor_communication', 'average_experience'])).toEqual(['average_experience']);
    expect(normalizeReviewTags(5, ['reliable', 'reliable', 'invalid'])).toEqual(['reliable']);
    expect(normalizeReviewTags(5, reviewTagsForRating(5).map((t) => t.id))).toHaveLength(3);
  });
});
