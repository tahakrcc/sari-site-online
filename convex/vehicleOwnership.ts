import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import schema from './schema';
import { blockedPlayerIds } from './lib/blocks';
import { galleryInventoryCapacity } from './lib/trade';

export const capacity = query({
  args: {},
  returns: v.union(v.null(), v.object({ used: v.number(), limit: v.number(), full: v.boolean() })),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    return player ? await galleryInventoryCapacity(ctx, player) : null;
  },
});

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
    // Legacy endpoint: history is no longer a public feature.
    if (!viewer || vehicle.ownerId !== viewer._id) return { page: [], isDone: true, continueCursor: '' };
    if (viewer && vehicle.ownerType === 'player'
      && (await blockedPlayerIds(ctx, viewer._id, [vehicle.ownerId])).has(vehicle.ownerId)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    return await ctx.db
      .query('vehicleOwnershipEvents')
      .withIndex('by_vehicleGameId_and_ownerId_and_acquiredAt', (q) =>
        q.eq('vehicleGameId', args.vehicleGameId).eq('ownerId', viewer._id))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});
