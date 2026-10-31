export type VehicleColor = 'graphite' | 'blue' | 'red' | 'white' | 'green';
export type VehicleFuel = 'Benzin' | 'Dizel' | 'Hibrit' | 'Elektrik';
export type VehicleTransmission = 'Otomatik' | 'Manuel';
export type VehicleRarity = 'standard' | 'special' | 'rare' | 'unique';
export type VehicleCategory = 'automobile' | 'suv' | 'electric' | 'motorcycle' | 'commercial' | 'marine' | 'caravan' | 'classic' | 'atv' | 'utv' | 'scrap';

export type VehicleSpecification = { group: 'Temel Bilgiler' | 'Motor ve Performans' | 'Donanım' | 'Teknik Bilgiler'; label: string; value: string };

export type VehicleOwner = {
  id: string;
  displayName: string;
  type: 'player' | 'system';
};

export type VehicleOwnershipRecord = {
  id: string;
  owner: VehicleOwner;
  acquiredAt: string;
  acquiredPrice: number;
  releasedAt?: string;
};

export type Vehicle = {
  id: string;
  isListed?: boolean;
  listingEligibility?: 'eligible' | 'listed' | 'damaged' | 'gallery_deal' | 'trade_offer';
  activeGalleryDeal?: {
    id: string;
    galleryName: string;
    status: 'pending' | 'countered';
    mode: 'outright' | 'consignment';
    price: number;
    commissionRate?: number;
    cancellationFee: number;
  };
  brand: string;
  model: string;
  trim: string;
  year: number;
  mileage: number;
  color: VehicleColor;
  colorName: string;
  fuel: VehicleFuel;
  transmission: VehicleTransmission;
  marketValue: number;
  lastSalePrice: number;
  rarity: VehicleRarity;
  serialNumber?: string;
  specialName?: string;
  collectionKey?: string;
  collectibleOnly?: boolean;
  editionNumber?: number;
  editionSize?: number;
  createdAt: string;
  currentOwner: VehicleOwner;
  ownershipHistory: VehicleOwnershipRecord[];
  category?: VehicleCategory;
  categoryLabel?: string;
  bodyType?: string;
  model3d?: string;
  usageLabel?: string;
  description?: string;
  specifications?: VehicleSpecification[];
  mediaCount?: number;
  exchange?: boolean;
  // Aracın model3d'sine karşılık gelen katalog stok fotoğrafları (storage URL).
  photoUrls?: string[];
};

// Bu kayıt yalnızca backend/ekspertiz alanında tutulacak. Public Vehicle içine eklenmez.
export type VehiclePrivateCondition = {
  enginePercent: number;
  transmissionPercent: number;
  bodyPercent: number;
  localPaintedParts?: BodyPartId[];
  paintedParts: BodyPartId[];
  replacedParts: BodyPartId[];
  damageRecord: number;
  damageRecordKnown?: boolean;
  permanentHistory?: import('../shared/vehicleHistory').PermanentVehicleHistory;
  airbagStatus: 'original' | 'deployed' | 'repaired';
  mileageVerified: boolean;
  overallPercent: number;
  scrapNote?: string;
};

export const VEHICLE_ID_PATTERN = /^SSO-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function isValidVehicleId(value: string) {
  return VEHICLE_ID_PATTERN.test(value);
}
import type { BodyPartId } from './market';
