import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import schema from './schema';
import { blockedPlayerIds } from './lib/blocks';

export const summary = query({
  args: {},
  returns: v.object({ activeOwnedCount: v.number() }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { activeOwnedCount: 0 };
    const row = await ctx.db
      .query('vehicleOwnershipSummaries')
      .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
      .unique();
    return { activeOwnedCount: row?.activeOwnedCount ?? 0 };
  },
});

export const ownsVehicle = query({
  args: { vehicleGameId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    return Boolean(
      vehicle
      && vehicle.ownerType === 'player'
      && vehicle.ownerId === player._id
      && vehicle.deletionArchiveState === undefined,
    );
  },
});

// Tam sahiplik gecmisi cursor ile okunur; araç belgesindeki ownershipHistory
// yalnız eski istemciler için sınırlı bir son-kayıt penceresidir.
export const historyPaged = query({
  args: { vehicleGameId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(schema.doc('vehicleOwnershipEvents')),
  handler: async (ctx, args) => {
    const vehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle || vehicle.deletionArchiveState) return { page: [], isDone: true, continueCursor: '' };
    const viewer = await currentPlayer(ctx);
    if (viewer && vehicle.ownerType === 'player'
      && (await blockedPlayerIds(ctx, viewer._id, [vehicle.ownerId])).has(vehicle.ownerId)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    return await ctx.db
      .query('vehicleOwnershipEvents')
      .withIndex('by_vehicleGameId_and_acquiredAt', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});
