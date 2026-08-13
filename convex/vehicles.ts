import { v } from 'convex/values';
import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { toClientVehicle } from './lib/mappers';

// Tüm araçlar (piyasa + oyuncu garajları). Reaktif — sahiplik değişince canlı güncellenir.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const vehicles = await ctx.db.query('vehicles').collect();
    return vehicles.map(toClientVehicle);
  },
});

export const get = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    return vehicle ? toClientVehicle(vehicle) : null;
  },
});

// Girişli oyuncunun sahip olduğu araçlar.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const vehicles = await ctx.db
      .query('vehicles')
      .withIndex('by_owner', (q) => q.eq('ownerId', player._id))
      .collect();
    return vehicles.map(toClientVehicle);
  },
});
