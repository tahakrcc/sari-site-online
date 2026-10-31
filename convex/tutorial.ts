import { v } from 'convex/values';
import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { availableBalance } from './lib/balance';
import { availabilityEligibility } from './lib/vehicleAvailability';
import { galleryInventoryCapacity } from './lib/trade';

// Small, indexed onboarding reads; never load the entire market or garage.
export const context = query({
  args: {},
  returns: v.union(v.null(), v.object({
    vehicleId: v.union(v.string(), v.null()),
    recommendation: v.union(v.null(), v.object({ id: v.string(), title: v.string(), price: v.number() })),
    canBuy: v.boolean(),
  })),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const owned = await ctx.db.query('vehicles').withIndex('by_owner_deletionArchiveState', q => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined)).order('desc').take(100);
    const vehicle = owned.find(item => availabilityEligibility(item, Date.now()) === 'eligible');
    if (vehicle) return { vehicleId: vehicle.gameId, recommendation: null, canBuy: true };
    const capacity = await galleryInventoryCapacity(ctx, player);
    if (capacity?.full) return { vehicleId: null, recommendation: null, canBuy: false };
    const candidates = (await Promise.all(['automobile', 'motorcycle', 'atv', 'utv'].map(category =>
      ctx.db.query('listings').withIndex('by_status_sellerType_category_price', q => q.eq('status', 'active').eq('sellerType', 'system').eq('category', category).lte('price', availableBalance(player))).order('asc').take(8)
    ))).flat().sort((a, b) => a.price - b.price);
    for (const listing of candidates) {
      const candidate = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
      if (!candidate || candidate.ownerType !== 'system' || candidate.ownerId !== listing.sellerId || candidate.deletionArchiveState) continue;
      if (candidate.availability?.hasUnrepairedDamage || candidate.availability?.partsOnly) continue;
      return { vehicleId: null, recommendation: { id: listing.gameId, title: `${listing.brand} ${listing.model}`, price: listing.price }, canBuy: true };
    }
    return { vehicleId: null, recommendation: null, canBuy: true };
  },
});
