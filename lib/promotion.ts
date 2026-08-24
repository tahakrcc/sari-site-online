import { PROMOTION_DURATION_HOURS } from '@/shared/promotionConfig';

// Öne çıkarma rozetinin canlı hesabı. Sunucu `promotionExpiresAt` alanını verir;
// "şu anda öne çıkıyor mu" kararı istemcide alınır. Zaman sunucuya argüman olarak
// gönderilmez — argüman sorgu anahtarının parçası olduğu için her dakika bütün
// istemcilerde eşzamanlı cache-miss ve gereksiz sorgu yüküne yol açıyordu.
export function isListingPromoted(
  listing: { promotionExpiresAt?: string | null; featured?: boolean },
  now: number = Date.now(),
): boolean {
  if (listing.promotionExpiresAt) {
    const expiresAt = Date.parse(listing.promotionExpiresAt);
    if (Number.isFinite(expiresAt)) return expiresAt > now;
  }
  return Boolean(listing.featured);
}

export const PROMOTION_BADGE_LABEL = `ÖNE ÇIKAN · ${PROMOTION_DURATION_HOURS} SAAT`;
