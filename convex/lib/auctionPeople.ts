import type { Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';

// Request-local only: repeated bids by one person must not hydrate the same
// profile again. Nothing survives this query or hides subsequent name changes.
export async function auctionPeople(ctx: Pick<QueryCtx, 'db'>, ids: Id<'players'>[]) {
  return new Map(await Promise.all([...new Set(ids)].map(async id =>
    [id, await ctx.db.get(id)] as const)));
}
