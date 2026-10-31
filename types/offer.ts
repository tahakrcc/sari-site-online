export type OfferStatus = 'pending' | 'countered' | 'accepted' | 'rejected' | 'cancelled' | 'expired';

export type OfferPaymentState = 'awaiting_buyer_funds' | 'buyer_ready';

export type OfferEvent = {
  id: string;
  type: 'offer' | 'counter' | 'buyer_counter' | 'counter_withdrawn' | 'accepted' | 'rejected' | 'funds_required' | 'buyer_ready' | 'cancelled' | 'expired';
  actorName: string;
  amount?: number;
  createdAt: string;
};

export type VehicleOffer = {
  id: string;
  listingId: string;
  vehicleId?: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerType?: 'system' | 'player';
  sellerName: string;
  askingPrice: number;
  amount: number;
  counterAmount?: number;
  status: OfferStatus;
  paymentState?: OfferPaymentState;
  paymentAmount?: number;
  sellerAcceptedAt?: string;
  fundsReadyNotificationCount?: number;
  lastFundsReadyNotifiedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
  events: OfferEvent[];
  otherAvatar?: string;
  otherFrame?: string;
  otherBadge?: string;
};

export type OfferResponseAction = 'accept' | 'reject' | 'counter' | 'accept_counter' | 'buyer_counter' | 'withdraw_counter';
