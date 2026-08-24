import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { requirePlayer } from './lib/players';
import { settleSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';

// İlan fiyatından doğrudan satın alma.
export const purchaseListing = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'purchaseListing', 30, 60_000);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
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
