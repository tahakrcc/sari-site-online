import { Id } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';

type AvailabilityOptions = {
  ignoreGalleryDealId?: Id<'galleryDeals'>;
};

/**
 * Bir araç aynı anda yalnızca tek bir ticari süreçte bulunabilir.
 * Bu kontrol mutation içinde çalıştığı için Convex'in optimistic concurrency
 * denetimi, eşzamanlı iki işlemin birlikte commit edilmesini de engeller.
 */
export async function assertVehicleAvailable(
  ctx: MutationCtx,
  vehicleGameId: string,
  options: AvailabilityOptions = {},
) {
  const [saleListings, rentalListings, rentalBookings, auctions, galleryDeals] = await Promise.all([
    ctx.db.query('listings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).collect(),
    ctx.db.query('classifiedListings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).collect(),
    ctx.db.query('rentalBookings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).collect(),
    ctx.db.query('auctions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).collect(),
    ctx.db.query('galleryDeals').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).collect(),
  ]);

  if (saleListings.some((listing) => listing.status === 'active')) {
    throw new Error('Bu araç aktif bir satış ilanında; önce ilanı kaldırın.');
  }
  if (rentalListings.some((listing) => listing.status === 'active')) {
    throw new Error('Bu araç aktif bir kiralama ilanında; önce ilanı kaldırın.');
  }
  if (rentalBookings.some((booking) => booking.status === 'confirmed')) {
    throw new Error('Bu aracın devam eden bir kiralaması var; araç iade edilmeden yeni işlem başlatılamaz.');
  }
  if (auctions.some((auction) => auction.status !== 'ended')) {
    throw new Error('Bu araç planlanmış veya aktif bir açık artırmada.');
  }
  if (
    galleryDeals.some(
      (deal) =>
        deal._id !== options.ignoreGalleryDealId &&
        (deal.status === 'pending' || deal.status === 'countered'),
    )
  ) {
    throw new Error('Bu araç için devam eden bir galeri anlaşması var.');
  }
}
