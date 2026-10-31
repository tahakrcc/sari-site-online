import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { requirePlayer } from './lib/players';
import { galleryInventoryCapacity, settleSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { expectedVehicleOwnerId } from './lib/listingLifecycle';

const purchaseReasonValidator = v.union(
  v.literal('ready'),
  v.literal('listing_unavailable'),
  v.literal('vehicle_unavailable'),
  v.literal('own_listing'),
  v.literal('insufficient_balance'),
  v.literal('gallery_full'),
);

export const readiness = query({
  args: { listingGameId: v.string() },
  returns: v.object({
    canPurchase: v.boolean(),
    reason: purchaseReasonValidator,
    price: v.number(),
    availableBalance: v.number(),
    inventory: v.union(v.null(), v.object({ used: v.number(), limit: v.number(), full: v.boolean() })),
  }),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const balance = availableBalance(buyer);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const inventory = await galleryInventoryCapacity(ctx, buyer);

    if (!listing || listing.status !== 'active') {
      return { canPurchase: false, reason: 'listing_unavailable' as const, price: listing?.price ?? 0, availableBalance: balance, inventory };
    }
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) return { canPurchase: false, reason: 'vehicle_unavailable' as const, price: listing.price, availableBalance: balance, inventory };
    if (vehicle.ownerId === buyer._id) return { canPurchase: false, reason: 'own_listing' as const, price: listing.price, availableBalance: balance, inventory };
    if (vehicle.ownerId !== expectedVehicleOwnerId(listing)) return { canPurchase: false, reason: 'vehicle_unavailable' as const, price: listing.price, availableBalance: balance, inventory };
    if (balance < listing.price) return { canPurchase: false, reason: 'insufficient_balance' as const, price: listing.price, availableBalance: balance, inventory };
    if (inventory?.full) return { canPurchase: false, reason: 'gallery_full' as const, price: listing.price, availableBalance: balance, inventory };
    return { canPurchase: true, reason: 'ready' as const, price: listing.price, availableBalance: balance, inventory };
  },
});

// İlan fiyatından doğrudan satın alma.
export const purchaseListing = mutation({
  args: { listingGameId: v.string() },
  returns: v.object({ vehicleGameId: v.string(), price: v.number() }),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'purchaseListing', 30, 60_000);
    // A response may be lost after a committed sale. Returning that sale makes
    // an explicit retry safe without charging the buyer a second time.
    const previous = await ctx.db.query('transactions')
      .withIndex('by_buyer_listing', (q) => q.eq('buyerId', buyer._id).eq('listingGameId', args.listingGameId))
      .first();
    if (previous) return { vehicleGameId: previous.vehicleGameId, price: previous.price };
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (listing?.kind === 'emergency' && listing.status !== 'active') throw new Error('Araç az önce başka bir oyuncu tarafından satın alındı veya ilan kapandı.');
    if (!listing || listing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId === buyer._id) throw new Error('Kendi aracınızı satın alamazsınız.');
    if (availableBalance(buyer) < listing.price) throw new Error('Satın alma için kullanılabilir bakiyeniz yetersiz.');

    await settleSale(ctx, { buyer, listing, vehicle, price: listing.price, source: 'listing' });
    return { vehicleGameId: vehicle.gameId, price: listing.price };
  },
});
