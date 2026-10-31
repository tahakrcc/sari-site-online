import { VehicleCategory, VehicleColor, VehicleRarity, VehicleSpecification } from './vehicle';

import { CAR_PART_IDS, vehiclePartIds } from '../shared/vehicleParts';

export type BodyPartId = string;

export type BodyPartStatus = 'original' | 'local_paint' | 'painted' | 'replaced' | 'damaged';
export type BodyConditionMap = Record<string, BodyPartStatus>;

export type SellerVehicleDeclaration = {
  bodyParts: BodyConditionMap;
  damageRecordClaim: number;
  damageRecordKnown?: boolean;
  repairCost?: number;
  airbagClaim: 'original' | 'deployed' | 'repaired' | 'unknown';
  description: string;
};

export type Listing = {
  kind?: 'emergency';
  emergencyStartsAt?: number;
  emergencyEndsAt?: number;
  id: string;
  vehicleId: string;
  title?: string;
  brand: string;
  model: string;
  trim: string;
  year: number;
  mileage: number;
  price: number;
  location: string;
  seller: string;
  sellerId: string;
  sellerType?: 'player' | 'system';
  sellerRating: number;
  postedAt: string;
  photoUrls?: string[];
  /** Liste sorgularında sunucunun toplu olarak hesapladığı favori durumu. */
  isFavorite?: boolean;
  publishedAt?: string;
  fuel: string;
  transmission: string;
  color: VehicleColor;
  featured?: boolean;
  promotionExpiresAt?: string;
  category?: VehicleCategory;
  conditionCategory?: VehicleCategory;
  categoryLabel?: string;
  bodyType?: string;
  model3d?: string;
  usageLabel?: string;
  description?: string;
  specifications?: VehicleSpecification[];
  mediaCount?: number;
  exchange?: boolean;
  rarity?: VehicleRarity;
  specialName?: string;
  serialNumber?: string;
  sellerDeclaration?: SellerVehicleDeclaration;
  conditionSource?: 'seller' | 'system';
  galleryName?: string;
  galleryPlateText?: string;
  galleryTier?: 1 | 2 | 3;
  consignedById?: string;
  listedByGalleryId?: string;
  commissionRate?: number;
  inspectionShared?: boolean;
  isConsignment?: boolean;
};

export type CreatePlayerListingDraft = {
  vehicleId: string;
  price: number;
  location: string;
  sellerId: string;
  sellerName: string;
  sellerRating: number;
  declaration: SellerVehicleDeclaration;
};

export const BODY_PART_IDS: BodyPartId[] = [...CAR_PART_IDS];

export const createOriginalBodyCondition = (category?: string): BodyConditionMap => Object.fromEntries(
  vehiclePartIds(category).map((id) => [id, 'original']),
) as BodyConditionMap;
