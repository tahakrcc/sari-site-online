import { v } from 'convex/values';
import { galleryProgression, legacyGalleryTier, type GalleryBusinessOwner } from '../../shared/galleryProgression';

export const galleryProgressionValidator = v.object({
  tier: v.number(), earnedSales: v.number(), nextTier: v.union(v.number(), v.null()),
  nextTierSales: v.union(v.number(), v.null()), nextTierRating: v.union(v.number(), v.null()),
  inventorySlots: v.number(), consignmentSlots: v.number(), maxCommissionRate: v.number(), weeklyUpkeep: v.number(),
});

// Numeric arguments remain available only to legacy callers/tests. Runtime
// business rules pass an owner so player XP does not control gallery benefits.
export function galleryTier(owner: number | GalleryBusinessOwner): 1 | 2 | 3 {
  return typeof owner === 'number' ? legacyGalleryTier(owner) : galleryProgression(owner).tier;
}
export function maxCommissionRate(owner: number | GalleryBusinessOwner): number {
  return { 1: 0.10, 2: 0.08, 3: 0.06 }[galleryTier(owner)];
}
export function inventorySlots(owner: number | GalleryBusinessOwner): number {
  return typeof owner === 'number'
    ? owner >= 75 ? 45 : { 1: 12, 2: 24, 3: 40 }[galleryTier(owner)]
    : galleryProgression(owner).inventorySlots;
}
export function activeConsignmentLimit(owner: number | GalleryBusinessOwner): number {
  return { 1: 15, 2: 30, 3: 60 }[galleryTier(owner)];
}

// Profil ve galeri vitrini tüm seviyelerde en fazla üç araç gösterir.
export function showcaseSlots(_level: number): number {
  return 3;
}

export function galleryTrustScore(input: {
  rating: number;
  successfulSales: number;
  totalSales: number;
  inspectionShareRate: number;
  acceptedDeals: number;
  cancelledDeals: number;
}) {
  const ratingScore = Math.min(1, Math.max(0, input.rating / 5)) * 40;
  const saleScore = Math.min(1, input.successfulSales / 20) * 20;
  const completionRate = input.totalSales > 0 ? input.successfulSales / input.totalSales : 0;
  const completionScore = Math.min(1, Math.max(0, completionRate)) * 15;
  const inspectionScore = Math.min(1, Math.max(0, input.inspectionShareRate)) * 15;
  const decidedDeals = input.acceptedDeals + input.cancelledDeals;
  const dealScore = (decidedDeals > 0 ? input.acceptedDeals / decidedDeals : 0.5) * 10;
  return Math.round(ratingScore + saleScore + completionScore + inspectionScore + dealScore);
}

// Konsinye komisyonunu doğrular ve tutarı hesaplar.
export function commissionAmount(price: number, rate: number): number {
  return Math.round(price * rate);
}
