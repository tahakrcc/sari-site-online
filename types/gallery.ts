import type { galleryProgression } from '@/shared/galleryProgression';
export type PlayerGallery = {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  foundedAt: string;
  theme: 'official' | 'midnight' | 'heritage';
  plateText?: string;
  logoText?: string;
  announcement?: string;
  floorCount?: 1 | 2 | 3;
  garageOwned?: boolean;
  garageVehicleId?: string;
  ownedCustomizationIds?: string[];
  equippedCustomizationIds?: string[];
  trustScore?: number;
  verified?: boolean;
  benefits?: {
    tier: 1 | 2 | 3;
    progression?: ReturnType<typeof galleryProgression>;
    inventorySlots: number;
    consignmentSlots: number;
    showcaseSlots: number;
    maxCommissionRate: number;
  };
};
