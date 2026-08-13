import type { VehicleOwner } from './vehicle';

export type MarketTransaction = {
  id: string;
  listingId: string;
  vehicleId: string;
  buyer: VehicleOwner;
  seller: VehicleOwner;
  price: number;
  completedAt: string;
  source?: 'listing' | 'offer' | 'auction';
  auctionId?: string;
};
