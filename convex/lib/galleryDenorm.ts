import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { buildListingSearchTokens } from '../../shared/search';
import { galleryTier } from './gallery';
import { adjustActiveListingCount, listingUsesGalleryQuota } from './listingSellerStats';

// İlan kartında gösterilen galeri bilgisi ilan belgesine denormalize edilir.
// Gerekçe: aksi hâlde her ilan listesi sorgusu satıcının `players` belgesini de
// okur; oyuncu belgesi ise her alışverişte, her XP kazanımında ve her takipçi
// değişiminde yazıldığı için tek bir satıcının bakiyesi değişince bütün pazar
// akışı tüm istemcilerde yeniden çalışırdı.

export type GalleryListingFields = {
  galleryName?: string;
  galleryPlateText?: string;
  galleryTier?: number;
};

// Satıcı belgesinden ilana yazılacak galeri alanları. Admin hesaplarının ilanları
// VIP (tier 3) etiketi taşımaz; galeri adı yine görünür.
export function galleryListingFields(seller: Doc<'players'> | null | undefined): GalleryListingFields {
  if (!seller?.gallery) return {};
  return {
    galleryName: seller.gallery.name,
    galleryPlateText: seller.gallery.plateText,
    galleryTier: seller.role !== 'player' ? 1 : galleryTier(seller),
  };
}

// Aynı alanların ilan belgesinden okunması. `hideGallery` seçildiyse ilan galeri
// markası taşımaz.
export function galleryFieldsFromListing(listing: Doc<'listings'>): GalleryListingFields {
  if (listing.hideGallery || listing.sellerType !== 'player') return {};
  return {
    galleryName: listing.galleryName,
    galleryPlateText: listing.galleryPlateText,
    galleryTier: listing.galleryTier,
  };
}

// Only active listings adopt today's business identity. Receipts and closed
// listings retain the identity that existed when their transaction completed.
export async function refreshActiveListingGalleryIdentity(
  ctx: MutationCtx,
  listing: Doc<'listings'>,
  seller: Doc<'players'> | null,
): Promise<boolean> {
  if (listing.status !== 'active' || listing.sellerType !== 'player' || !seller?.gallery) return false;
  // A consignment belongs to its original vehicle owner, but is marketed by
  // the appointed gallery. Never replace that appointment with the owner.
  if (listing.consignedById && listing.listedByGalleryId !== seller._id) return false;
  const fields = galleryListingFields(seller);
  const patch = {
    ...fields,
    sellerName: seller.gallery.name,
    hideGallery: undefined,
    listedByGalleryId: seller._id,
    searchTokens: buildListingSearchTokens([
      listing.gameId, listing.vehicleGameId, listing.title, listing.brand,
      listing.model, listing.trim, listing.year, listing.mileage, listing.fuel,
      listing.transmission, listing.color, listing.categoryLabel, listing.bodyType,
      listing.location, seller.gallery.name, listing.specialName, listing.serialNumber,
    ]),
  };
  if (Object.entries(patch).every(([key, value]) => listing[key as keyof Doc<'listings'>] === value)) return false;
  const nextListing = { ...listing, ...patch };
  if (listing.sellerStatsCounted && listingUsesGalleryQuota(listing, seller._id) !== listingUsesGalleryQuota(nextListing, seller._id)) {
    await adjustActiveListingCount(ctx, listing, -1);
    await adjustActiveListingCount(ctx, nextListing, 1);
  }
  await ctx.db.patch(listing._id, patch);
  return true;
}

// Normal active listing capacity is bounded. Legacy rows beyond this batch
// are handled by the existing cursor-based backfill, never a table-wide write.
const SYNC_LIMIT = 200;
export async function syncListingGalleryFields(ctx: MutationCtx, sellerId: Id<'players'>): Promise<number> {
  const seller = await ctx.db.get(sellerId);
  if (!seller) return 0;
  const listings = await ctx.db.query('listings')
    .withIndex('by_seller_status', (q) => q.eq('sellerId', sellerId).eq('status', 'active'))
    .take(SYNC_LIMIT);
  let updated = 0;
  for (const listing of listings) {
    if (await refreshActiveListingGalleryIdentity(ctx, listing, seller)) updated += 1;
  }
  return updated;
}
