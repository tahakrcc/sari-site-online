import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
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
    galleryTier: seller.role !== 'player' ? 1 : galleryTier(seller.level),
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

function sameFields(a: GalleryListingFields, b: GalleryListingFields): boolean {
  return a.galleryName === b.galleryName
    && a.galleryPlateText === b.galleryPlateText
    && a.galleryTier === b.galleryTier;
}

// Satıcının aktif ilanlarındaki galeri alanlarını tazeler. Aktif ilan sayısı
// envanter/konsinye slotlarıyla sınırlı olduğu için (en fazla birkaç düzine)
// tek transaction içinde güvenle çalışır; yine de üst sınır uygulanır.
const SYNC_LIMIT = 200;

export async function syncListingGalleryFields(
  ctx: MutationCtx,
  sellerId: Id<'players'>,
): Promise<number> {
  const seller = await ctx.db.get(sellerId);
  if (!seller) return 0;
  const fields = galleryListingFields(seller);
  const listings = await ctx.db
    .query('listings')
    .withIndex('by_seller_status', (q) => q.eq('sellerId', sellerId).eq('status', 'active'))
    .take(SYNC_LIMIT);
  let updated = 0;
  for (const listing of listings) {
    const current: GalleryListingFields = {
      galleryName: listing.galleryName,
      galleryPlateText: listing.galleryPlateText,
      galleryTier: listing.galleryTier,
    };
    if (sameFields(current, fields)) continue;
    const wasGalleryQuota = listingUsesGalleryQuota(listing, sellerId);
    const nextListing = { ...listing, ...fields };
    const willUseGalleryQuota = listingUsesGalleryQuota(nextListing, sellerId);
    if (listing.sellerStatsCounted && wasGalleryQuota !== willUseGalleryQuota) {
      await adjustActiveListingCount(ctx, listing, -1);
      await adjustActiveListingCount(ctx, nextListing, 1);
    }
    await ctx.db.patch(listing._id, {
      galleryName: fields.galleryName,
      galleryPlateText: fields.galleryPlateText,
      galleryTier: fields.galleryTier,
    });
    updated += 1;
  }
  return updated;
}

// Seviye değişimi galeri tier'ını da değiştirdiyse ilanları tazele.
export async function syncListingGalleryFieldsOnLevelChange(
  ctx: MutationCtx,
  seller: Doc<'players'>,
  nextLevel: number,
): Promise<void> {
  if (!seller.gallery) return;
  if (seller.role !== 'player') return;
  if (galleryTier(seller.level) === galleryTier(nextLevel)) return;
  await syncListingGalleryFields(ctx, seller._id);
}
