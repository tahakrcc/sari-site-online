import type { VehicleOffer } from '@/types/offer';
import type { TradeOffer } from '@/types/trade';

export function offerDetailRoute(offer: Pick<VehicleOffer, 'id' | 'listingId'>) {
  return { pathname: '/offer/[id]' as const, params: { id: offer.listingId, offerId: offer.id } };
}

export function tradeDetailRoute(trade: Pick<TradeOffer, 'id' | 'listingGameId'>) {
  return { pathname: '/trade/[id]' as const, params: { id: trade.listingGameId, tradeOfferId: trade.id } };
}

export function isLiveTransaction(status: string, expiresAt: string | undefined, now: number) {
  return (status === 'pending' || status === 'countered')
    && (expiresAt === undefined || Date.parse(expiresAt) > now);
}
