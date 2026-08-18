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
  ownedCustomizationIds?: string[];
  equippedCustomizationIds?: string[];
  trustScore?: number;
  verified?: boolean;
  benefits?: {
    tier: 1 | 2 | 3;
    inventorySlots: number;
    consignmentSlots: number;
    showcaseSlots: number;
    maxCommissionRate: number;
  };
};
