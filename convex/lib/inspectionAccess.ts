import { Id } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';

export async function hasInspectionAccess(
  ctx: MutationCtx,
  listingGameId: string,
  playerId: Id<'players'>,
) {
  const inspection = await ctx.db
    .query('inspections')
    .withIndex('by_listing_requester', (q) => q.eq('listingGameId', listingGameId).eq('requestedBy', playerId))
    .unique();
  if (inspection) return true;

  const listing = await ctx.db
    .query('listings')
    .withIndex('by_gameId', (q) => q.eq('gameId', listingGameId))
    .unique();
  return Boolean(listing?.inspectionShared);
}
