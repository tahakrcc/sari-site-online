import { Doc } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';

export function expectedVehicleOwnerId(listing: Doc<'listings'>) {
  return listing.consignedById ?? listing.sellerId;
}

export function assertListingMatchesVehicle(listing: Doc<'listings'>, vehicle: Doc<'vehicles'>) {
  if (listing.vehicleGameId !== vehicle.gameId) throw new Error('İlan ile araç kaydı eşleşmiyor.');
  if (vehicle.ownerId !== expectedVehicleOwnerId(listing)) {
    throw new Error('Araç sahipliği ilan sahibiyle eşleşmiyor.');
  }
}

export async function rejectActiveOffers(ctx: MutationCtx, listingGameId: string, now = Date.now()) {
  const offers = await ctx.db
    .query('offers')
    .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
    .collect();
  for (const offer of offers) {
    if (offer.status === 'pending' || offer.status === 'countered') {
      await ctx.db.patch(offer._id, { status: 'rejected', updatedAt: now });
    }
  }
}

export async function rejectPendingRentalBookings(ctx: MutationCtx, listingGameId: string, now = Date.now()) {
  const bookings = await ctx.db
    .query('rentalBookings')
    .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
    .collect();
  for (const booking of bookings) {
    if (booking.status !== 'pending') continue;
    await ctx.db.patch(booking._id, { status: 'rejected' });
    await ctx.db.insert('notifications', {
      playerId: booking.renterId,
      listingGameId,
      vehicleGameId: booking.vehicleGameId,
      type: 'rental_rejected',
      title: 'Kiralama ilanı kapatıldı',
      message: `${booking.title} için bekleyen talebiniz ilan kapatıldığı için reddedildi.`,
      read: false,
      createdAt: now,
    });
  }
}
