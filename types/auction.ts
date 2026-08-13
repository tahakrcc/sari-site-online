import { VehicleOwner } from './vehicle';

export type AuctionStatus = 'scheduled' | 'active' | 'ended';

export type AuctionBid = {
  id: string;
  bidder: VehicleOwner;
  amount: number;
  placedAt: string;
};

export type VehicleAuction = {
  id: string;
  vehicleId: string;
  seller: VehicleOwner;
  startingPrice: number;
  minimumIncrement: number;
  startsAt: string;
  endsAt: string;
  status: AuctionStatus;
  bids: AuctionBid[];
  winner?: VehicleOwner;
  winningPrice?: number;
  settledAt?: string;
};

export type AuctionSettings = {
  startingPrice: number;
  minimumIncrement: number;
  startsAt: string;
  endsAt: string;
};
