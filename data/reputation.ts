import { ReviewTagId } from '@/types/reputation';

import { reviewTags } from '../shared/reviewTags';
export { reviewTags, reviewTagsForRating, normalizeReviewTags } from '../shared/reviewTags';

export function reviewTagLabel(id: ReviewTagId) {
  return reviewTags.find((tag) => tag.id === id)?.label ?? id;
}
