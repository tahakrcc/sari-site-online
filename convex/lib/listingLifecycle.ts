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
