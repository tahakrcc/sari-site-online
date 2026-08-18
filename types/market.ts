import { VehicleCategory, VehicleColor, VehicleRarity, VehicleSpecification } from './vehicle';

export type BodyPartId =
  | 'front_bumper'
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'rear_bumper'
  | 'left_front_fender'
  | 'right_front_fender'
  | 'left_front_door'
  | 'right_front_door'
  | 'left_rear_door'
  | 'right_rear_door';

export type BodyPartStatus = 'original' | 'local_paint' | 'painted' | 'replaced';
export type BodyConditionMap = Record<BodyPartId, BodyPartStatus>;

export type SellerVehicleDeclaration = {
  bodyParts: BodyConditionMap;
  damageRecordClaim: number;
  airbagClaim: 'original' | 'deployed' | 'repaired' | 'unknown';
  description: string;
};

export type Listing = {
  id: string;
  vehicleId: string;
  brand: string;
  model: string;
  trim: string;
  year: number;
  mileage: number;
  price: number;
  location: string;
  seller: string;
  sellerId: string;
  sellerRating: number;
  postedAt: string;
  photoUrls?: string[];
  publishedAt?: string;
  fuel: string;
  transmission: string;
  color: VehicleColor;
  featured?: boolean;
  promotionExpiresAt?: string;
  category?: VehicleCategory;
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

export const BODY_PART_IDS: BodyPartId[] = [
  'front_bumper', 'hood', 'roof', 'trunk', 'rear_bumper',
  'left_front_fender', 'right_front_fender', 'left_front_door', 'right_front_door',
  'left_rear_door', 'right_rear_door',
];

export const createOriginalBodyCondition = (): BodyConditionMap => Object.fromEntries(
  BODY_PART_IDS.map((id) => [id, 'original']),
) as BodyConditionMap;
