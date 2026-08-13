import { VehicleColor, VehicleFuel, VehiclePrivateCondition, VehicleRarity, VehicleTransmission } from './vehicle';
import { AuctionSettings } from './auction';

export type AdminVehicleDraft = {
  brand: string;
  model: string;
  trim: string;
  year: number;
  mileage: number;
  color: VehicleColor;
  colorName: string;
  fuel: VehicleFuel;
  transmission: VehicleTransmission;
  bodyType: string;
  motorPower: number;
  engineVolume: number;
  traction: string;
  marketValue: number;
  salePrice: number;
  rarity: VehicleRarity;
  specialName?: string;
  editionSize?: number;
  publishAsListing: boolean;
  auction?: AuctionSettings;
  condition: VehiclePrivateCondition;
};

export type AdminCreateVehicleResult = {
  vehicleId: string;
  listingId?: string;
  auctionId?: string;
};
