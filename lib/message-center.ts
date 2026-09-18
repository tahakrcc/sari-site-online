import type { MessageThread } from '@/types/messaging';
import type { OfferStatus } from '@/types/offer';
import type { TradeOfferStatus } from '@/types/trade';

type OfferActionState = {
  sellerId: string;
  buyerId: string;
  status: OfferStatus;
  paymentState?: 'awaiting_buyer_funds' | 'buyer_ready';
};

type TradeActionState = {
  recipientId: string;
  proposerId: string;
  status: TradeOfferStatus;
};

export function isOfferAwaitingPlayer(offer: OfferActionState, playerId: string) {
  if (offer.paymentState === 'awaiting_buyer_funds') return offer.buyerId === playerId;
  if (offer.paymentState === 'buyer_ready') return offer.sellerId === playerId;
  return (offer.sellerId === playerId && offer.status === 'pending')
    || (offer.buyerId === playerId && offer.status === 'countered');
}

export function isTradeAwaitingPlayer(trade: TradeActionState, playerId: string) {
  return (trade.recipientId === playerId && trade.status === 'pending')
    || (trade.proposerId === playerId && trade.status === 'countered');
}

export function countUnreadThreads(threads: Pick<MessageThread, 'unreadCount'>[]) {
  return threads.filter((thread) => (thread.unreadCount ?? 0) > 0).length;
}

export function countAwaitingOffers(offers: OfferActionState[], playerId: string) {
  return offers.filter((offer) => isOfferAwaitingPlayer(offer, playerId)).length;
}

export function countAwaitingTrades(trades: TradeActionState[], playerId: string) {
  return trades.filter((trade) => isTradeAwaitingPlayer(trade, playerId)).length;
}
