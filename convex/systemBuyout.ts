import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { requirePlayer, assertPlayerCanTrade } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { assertListingMatchesVehicle, rejectActiveOffers } from './lib/listingLifecycle';
import { setListingStatus } from './lib/aggregations';
import { applyXpAndPatch } from './lib/playerXp';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { insertTransactionWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';
import { enqueueListingReportCleanup } from './lib/listingReportCleanup';
import { systemBuyoutPrice, systemSourceAcquisitionPrice, SYSTEM_BUYOUT_WAIT_MS } from '../shared/systemBuyout';

function eligible(listing: Doc<'listings'>, vehicle: Doc<'vehicles'>, player: Doc<'players'>) {
  return listing.status === 'active' && listing.sellerType === 'player'
    && listing.sellerId === player._id && !listing.consignedById && !listing.listedByGalleryId
    && listing.kind !== 'emergency' && vehicle.ownerType === 'player'
    && vehicle.ownerId === player._id && vehicle.deletionArchiveState === undefined
    && vehicle.rarity === 'standard' && player.successfulSaleCount === 0 && !player.gallery;
}

const quoteValidator = v.union(v.null(), v.object({
  amount: v.number(), marketValue: v.number(), askingPrice: v.number(), availableAt: v.number(),
}));

export const quote = query({
  args: { listingGameId: v.string() }, returns: quoteValidator,
  handler: async (ctx, { listingGameId }) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    if (!listing) return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle || !eligible(listing, vehicle, player)) return null;
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    const amount = systemBuyoutPrice(vehicle.marketValue, condition, systemSourceAcquisitionPrice(vehicle.ownershipHistory));
    return amount > 0 ? { amount, marketValue: vehicle.marketValue, askingPrice: listing.price, availableAt: listing.publishedAt + SYSTEM_BUYOUT_WAIT_MS } : null;
  },
});

export const accept = mutation({
  args: { listingGameId: v.string(), expectedAmount: v.number() },
  returns: v.object({ price: v.number(), vehicleGameId: v.string() }),
  handler: async (ctx, { listingGameId, expectedAmount }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    await checkRateLimit(ctx, player._id, 'systemBuyout', 3, 60_000);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    if (!listing) throw new Error('İlan bulunamadı.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle || !eligible(listing, vehicle, player)) throw new Error('Bu ilan için sistem alımı kullanılamıyor.');
    assertListingMatchesVehicle(listing, vehicle);
    const now = Date.now();
    if (now < listing.publishedAt + SYSTEM_BUYOUT_WAIT_MS) throw new Error('Sistem teklifi henüz hazır değil.');
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    const price = systemBuyoutPrice(vehicle.marketValue, condition, systemSourceAcquisitionPrice(vehicle.ownershipHistory));
    if (!price || price !== expectedAmount) throw new Error('Teklif değişti. Güncel tutarı kontrol edip tekrar onayla.');

    const xp = await applyXpAndPatch(ctx, player, [{ reason: 'sale', label: 'Satış', amount: 50 }], {
      balance: player.balance + price,
      saleCount: player.saleCount + 1,
      successfulSaleCount: player.successfulSaleCount + 1,
      totalTradeVolume: player.totalTradeVolume + price,
    });
    await recordWeeklyActivity(ctx, player, { sales: 1, profit: 0, volume: price, xp: xp.xp - player.xp, trades: 1 }, now);
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle, eventKey: `${vehicle.gameId}:system-buyout:${listing.gameId}`,
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Bayi',
      acquiredAt: now, acquiredPrice: price, source: 'admin',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, { ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Bayi',
      ownershipSummaryVersion: 1, ownershipEventsVersion: 1,
      lastSalePrice: price, ownershipHistory,
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    await setListingStatus(ctx, listing._id, 'closed');
    await rejectActiveOffers(ctx, listing.gameId, now);
    await enqueueListingReportCleanup(ctx, listing.gameId);
    await insertTransactionWithMetrics(ctx, {
      listingGameId: listing.gameId, vehicleGameId: vehicle.gameId,
      buyerType: 'system', buyerId: 'system-market', buyerName: 'Sistem Bayi',
      sellerType: 'player', sellerId: player._id, sellerName: player.displayName,
      price, source: 'listing', vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      vehicleBrand: vehicle.brand, listingPublishedAt: listing.publishedAt,
      sellerAccounting: { acquisition: vehicle.lastSalePrice, saleFees: 0, proceeds: price, margin: price - vehicle.lastSalePrice },
      completedAt: now,
    });
    await insertNotification(ctx, {
      playerId: player._id, type: 'sale', title: 'Aracın satıldı',
      message: `${vehicle.brand} ${vehicle.model} sistem teklifinle ${new Intl.NumberFormat('tr-TR').format(price)} ₺'ye satıldı.`,
      read: false, createdAt: now,
    });
    return { price, vehicleGameId: vehicle.gameId };
  },
});
