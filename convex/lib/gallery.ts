// Galeri tier'ı ve tier'a bağlı ayrıcalıklar (komisyon tavanı, slotlar).
// Tier eşikleri istemci tarafındaki getGalleryTier ile aynı olmalı (Sv15 → 2, Sv25 → 3).

export function galleryTier(level: number): 1 | 2 | 3 {
  if (level >= 25) return 3;
  if (level >= 15) return 2;
  return 1;
}

// Konsinye komisyon tavanı (0-1). Tier yükseldikçe düşer → daha rekabetçi galeri.
const COMMISSION_CAP: Record<1 | 2 | 3, number> = { 1: 0.10, 2: 0.08, 3: 0.06 };
export function maxCommissionRate(level: number): number {
  return COMMISSION_CAP[galleryTier(level)];
}

// Galerinin aynı anda tutabileceği outright envanter (sistem-dışı sahip olduğu araç) sayısı.
export function inventorySlots(level: number): number {
  return level >= 75 ? 45 : { 1: 12, 2: 24, 3: 40 }[galleryTier(level)];
}

// Galerinin aynı anda taşıyabileceği aktif konsinye ilan sayısı.
export function activeConsignmentLimit(level: number): number {
  return { 1: 15, 2: 30, 3: 60 }[galleryTier(level)];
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
