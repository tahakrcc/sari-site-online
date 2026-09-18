import { PROMOTION_DURATION_HOURS } from '../shared/promotionConfig';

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

export function promotionRemainingLabel(
  promotionExpiresAt?: string | null,
  now: number = Date.now(),
): string | null {
  if (!promotionExpiresAt) return null;
  const expiresAt = Date.parse(promotionExpiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  const totalSeconds = Math.max(0, Math.ceil((expiresAt - now) / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

export const PROMOTION_BADGE_LABEL = `ÖNE ÇIKAN · ${PROMOTION_DURATION_HOURS} SAAT`;
