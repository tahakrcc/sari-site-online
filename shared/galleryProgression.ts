export type GalleryTier = 1 | 2 | 3;
export type GalleryProgressionState = {
  progressionVersion?: number;
  successfulSalesBaseline?: number;
  progressionConsignmentSales?: number;
  earnedTierFloor?: GalleryTier;
  legacyInventoryFloor?: number;
  weeklyUpkeepAmount?: number;
};
export type GalleryBusinessOwner = {
  level: number;
  successfulSaleCount: number;
  reputationRating: number;
  gallery?: GalleryProgressionState | null;
};
export const GALLERY_TIER_REQUIREMENTS = {
  1: { sales: 0, rating: 0 },
  2: { sales: 5, rating: 3 },
  3: { sales: 20, rating: 4 },
} as const;
export function legacyGalleryTier(level: number): GalleryTier {
  return level >= 25 ? 3 : level >= 15 ? 2 : 1;
}
export function newGalleryProgression(successfulSalesBaseline: number): Required<GalleryProgressionState> {
  return { progressionVersion: 1, successfulSalesBaseline, progressionConsignmentSales: 0,
    earnedTierFloor: 1, legacyInventoryFloor: 0, weeklyUpkeepAmount: 10_000 };
}
// Missing fields are old galleries, never new businesses. Capture their old
// rights before applying a level/counter change or in the bounded migration.
export function materializeGalleryProgression(owner: GalleryBusinessOwner): Required<GalleryProgressionState> {
  if (owner.gallery?.progressionVersion === 1) return {
    progressionVersion: 1,
    successfulSalesBaseline: owner.gallery.successfulSalesBaseline ?? owner.successfulSaleCount,
    progressionConsignmentSales: owner.gallery.progressionConsignmentSales ?? 0,
    earnedTierFloor: owner.gallery.earnedTierFloor ?? 1,
    legacyInventoryFloor: owner.gallery.legacyInventoryFloor ?? 0,
    weeklyUpkeepAmount: owner.gallery.weeklyUpkeepAmount ?? 10_000,
  };
  const tier = legacyGalleryTier(owner.level);
  return { progressionVersion: 1, successfulSalesBaseline: owner.successfulSaleCount,
    progressionConsignmentSales: 0, earnedTierFloor: tier,
    legacyInventoryFloor: owner.level >= 75 ? 45 : 0,
    weeklyUpkeepAmount: { 1: 10_000, 2: 25_000, 3: 50_000 }[tier] };
}
export function galleryProgression(owner: GalleryBusinessOwner) {
  const state = materializeGalleryProgression(owner);
  const earnedSales = Math.max(0, owner.successfulSaleCount - state.successfulSalesBaseline) + state.progressionConsignmentSales;
  const qualified: GalleryTier = earnedSales >= 20 && owner.reputationRating >= 4 ? 3
    : earnedSales >= 5 && owner.reputationRating >= 3 ? 2 : 1;
  const tier = Math.max(state.earnedTierFloor, qualified) as GalleryTier;
  const nextTier = tier < 3 ? (tier + 1) as GalleryTier : null;
  return {
    tier, earnedSales, nextTier,
    nextTierSales: nextTier ? GALLERY_TIER_REQUIREMENTS[nextTier].sales : null,
    nextTierRating: nextTier ? GALLERY_TIER_REQUIREMENTS[nextTier].rating : null,
    inventorySlots: Math.max(state.legacyInventoryFloor, { 1: 12, 2: 24, 3: 40 }[tier]),
    consignmentSlots: { 1: 15, 2: 30, 3: 60 }[tier],
    maxCommissionRate: { 1: 0.10, 2: 0.08, 3: 0.06 }[tier],
    weeklyUpkeep: state.weeklyUpkeepAmount,
  };
}
