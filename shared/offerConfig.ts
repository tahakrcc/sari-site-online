export const OFFER_RULES = {
  ttlMs: 24 * 60 * 60 * 1_000,
  fundsReadyNotificationCooldownMs: 30 * 60 * 1_000,
  fundsReadyNotificationLimit: 3,
} as const;

export function offerExpiresAt(createdAt: number, storedExpiresAt?: number) {
  return storedExpiresAt ?? createdAt + OFFER_RULES.ttlMs;
}

export function offerPaymentAmount(offer: { amount: number; counterAmount?: number; paymentAmount?: number }) {
  return offer.paymentAmount ?? offer.counterAmount ?? offer.amount;
}

export function offerRemainingLabel(expiresAt: string | number | undefined, now: number) {
  if (expiresAt === undefined) return '24 saat geçerli';
  const remaining = new Date(expiresAt).getTime() - now;
  if (remaining <= 0) return 'Süresi doldu';
  const totalMinutes = Math.max(1, Math.ceil(remaining / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} sa ${minutes} dk kaldı` : `${minutes} dk kaldı`;
}

export function fundsReadyNextAllowedAt(lastNotifiedAt?: string | number) {
  if (lastNotifiedAt === undefined) return 0;
  return new Date(lastNotifiedAt).getTime() + OFFER_RULES.fundsReadyNotificationCooldownMs;
}
