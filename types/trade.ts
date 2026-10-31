export type TradeOfferStatus = 'pending' | 'countered' | 'accepted' | 'rejected' | 'cancelled' | 'expired';

export type TradeOfferEvent = {
  id: string;
  type: 'offer' | 'counter' | 'counter_withdrawn' | 'accepted' | 'rejected' | 'cancelled' | 'expired';
  actorName: string;
  cashAmount?: number;
  createdAt: string;
};

export type TradeOffer = {
  id: string;
  listingGameId: string;
  targetVehicleGameId: string;
  offeredVehicleGameId: string;
  proposerId: string;
  proposerName: string;
  recipientId: string;
  recipientName: string;
  targetVehicleTitle: string;
  offeredVehicleTitle: string;
  targetVehicleValue: number;
  offeredVehicleValue: number;
  offeredVehicleScrapHistory: boolean;
  offeredVehiclePhotoUrl?: string;
  targetVehiclePhotoUrl?: string;
  otherAvatar?: string;
  otherFrame?: string;
  otherBadge?: string;
  cashAmount: number;
  counterCashAmount?: number;
  feeEstimate: number;
  status: TradeOfferStatus;
  events: TradeOfferEvent[];
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

export type TradeVehicleCandidate = {
  id: string;
  title: string;
  year: number;
  mileage: number;
  marketValue: number;
  tradeValue: number;
  feeEstimate: number;
  scrapHistory: boolean;
  hasDamage: boolean;
  photoUrls: string[];
};
