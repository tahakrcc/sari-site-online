import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalMutation } from '../_generated/server';

const BATCH = 100;
const continueBackfillRef = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; updated: number; isDone: boolean }
>('migrations/backfillVehicleEventPlayers:run');

// Eski olayları, migration anında araca sahip olan oyuncunun kişisel akışına
// bağlar. İşlem idempotenttir ve cursor ile küçük transaction'lara bölünür.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('vehicleEvents').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let updated = 0;
    for (const event of page.page) {
      if (event.playerId) continue;
      const vehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', event.vehicleGameId))
        .unique();
      if (!vehicle) continue;
      const historicalOwner = [...vehicle.ownershipHistory]
        .reverse()
        .find((entry) => entry.ownerType === 'player'
          && entry.acquiredAt <= event.createdAt
          && (entry.releasedAt === undefined || event.createdAt <= entry.releasedAt));
      const ownerId = historicalOwner?.ownerId
        ?? (vehicle.ownerType === 'player' ? vehicle.ownerId : undefined);
      if (!ownerId) continue;
      const playerId = ctx.db.normalizeId('players', ownerId);
      if (!playerId) continue;
      await ctx.db.patch(event._id, { playerId });
      updated += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueBackfillRef, {
        cursor: page.continueCursor,
      });
    }
    return { scanned: page.page.length, updated, isDone: page.isDone };
  },
});
