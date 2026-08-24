import { Doc } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';
import { internal } from '../_generated/api';

const OFFER_REJECTION_BATCH = 50;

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
  const [pending, countered] = await Promise.all([
    ctx.db.query('offers').withIndex('by_listing_status', (q) => q.eq('listingGameId', listingGameId).eq('status', 'pending')).take(OFFER_REJECTION_BATCH),
    ctx.db.query('offers').withIndex('by_listing_status', (q) => q.eq('listingGameId', listingGameId).eq('status', 'countered')).take(OFFER_REJECTION_BATCH),
  ]);
  const offers = [...pending, ...countered];
  for (const offer of offers) {
    await ctx.db.patch(offer._id, { status: 'rejected', updatedAt: now });
  }
  const hasMore = pending.length === OFFER_REJECTION_BATCH || countered.length === OFFER_REJECTION_BATCH;
  if (hasMore) {
    await ctx.scheduler.runAfter(0, internal.offers.rejectClosedBatch, { listingGameId });
  }
  return { rejected: offers.length, hasMore };
}
