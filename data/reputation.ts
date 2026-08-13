import { ReviewTagId } from '@/types/reputation';

export const reviewTags: { id: ReviewTagId; label: string }[] = [
  { id: 'reliable', label: 'Güvenilir satıcı' },
  { id: 'accurate_listing', label: 'İlan bilgileri doğru' },
  { id: 'fast_transfer', label: 'Hızlı devir' },
  { id: 'good_communication', label: 'İletişimi iyi' },
];

export function reviewTagLabel(id: ReviewTagId) {
  return reviewTags.find((tag) => tag.id === id)?.label ?? id;
}
