export type OfferStatus = 'pending' | 'countered' | 'accepted' | 'rejected';

export type OfferEvent = {
  id: string;
  type: 'offer' | 'counter' | 'accepted' | 'rejected';
  actorName: string;
  amount?: number;
  createdAt: string;
};

export type VehicleOffer = {
  id: string;
  listingId: string;
  listingKind?: 'vehicle' | 'classified';
  classifiedSection?: string;
  vehicleId?: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  askingPrice: number;
  amount: number;
  counterAmount?: number;
  status: OfferStatus;
  createdAt: string;
  updatedAt: string;
  events: OfferEvent[];
};

export type OfferResponseAction = 'accept' | 'reject' | 'counter' | 'accept_counter';
