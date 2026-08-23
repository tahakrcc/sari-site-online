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
  const [activeListing, pendingDeals, counteredDeals] = await Promise.all([
    ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'active')).first(),
    ctx.db.query('galleryDeals').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'pending')).take(2),
    ctx.db.query('galleryDeals').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'countered')).take(2),
  ]);

  if (activeListing) {
    throw new Error('Bu araç aktif bir satış ilanında; önce ilanı kaldırın.');
  }
  if ([...pendingDeals, ...counteredDeals].some((deal) => deal._id !== options.ignoreGalleryDealId)) {
    throw new Error('Bu araç için devam eden bir galeri anlaşması var.');
  }
}
