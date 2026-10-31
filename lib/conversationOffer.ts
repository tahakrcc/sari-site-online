import type { VehicleOffer } from '@/types/offer';

export function isActionableConversationOffer(
  offer: Pick<VehicleOffer, 'status' | 'expiresAt' | 'paymentState'>,
  now: number,
): boolean {
  if (offer.status === 'accepted') {
    return offer.paymentState === 'awaiting_buyer_funds' || offer.paymentState === 'buyer_ready';
  }
  return (offer.status === 'pending' || offer.status === 'countered')
    && (!offer.expiresAt || Date.parse(offer.expiresAt) > now);
}
