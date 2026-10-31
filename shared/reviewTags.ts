export const reviewTags = [
  { id: 'misleading_listing', label: 'İlanla uyuşmuyor', ratings: [1, 2] },
  { id: 'undisclosed_damage', label: 'Belirtilmeyen hasar', ratings: [1, 2] },
  { id: 'poor_communication', label: 'İletişim zayıf', ratings: [1, 2] },
  { id: 'difficult_transaction', label: 'Sorunlu alışveriş', ratings: [1, 2] },
  { id: 'average_experience', label: 'Ortalama deneyim', ratings: [3] },
  { id: 'adequate_communication', label: 'İletişim yeterli', ratings: [3] },
  { id: 'partly_accurate_listing', label: 'İlan kısmen doğru', ratings: [3] },
  { id: 'slow_transfer', label: 'Devir yavaştı', ratings: [3] },
  { id: 'reliable', label: 'Güvenilir satıcı', ratings: [4, 5] },
  { id: 'accurate_listing', label: 'İlan bilgileri doğru', ratings: [4, 5] },
  { id: 'fast_transfer', label: 'Hızlı devir', ratings: [4, 5] },
  { id: 'good_communication', label: 'İletişimi iyi', ratings: [4, 5] },
] as const;

export type ReviewTagId = typeof reviewTags[number]['id'];

export function reviewTagsForRating(rating: number) {
  return reviewTags.filter((tag) => (tag.ratings as readonly number[]).includes(rating));
}

export function normalizeReviewTags(rating: number, ids: readonly string[]): ReviewTagId[] {
  const allowed = new Set<string>(reviewTagsForRating(rating).map((tag) => tag.id));
  return [...new Set(ids)].filter((id): id is ReviewTagId => allowed.has(id)).slice(0, 3);
}
