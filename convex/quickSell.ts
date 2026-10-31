import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx, MutationCtx } from './_generated/server';
import { requirePlayer, assertPlayerCanTrade } from './lib/players';
import { assertVehicleAvailable, hasBrokerageSaleLock } from './lib/vehicleAvailability';
import { checkRateLimit } from './lib/rateLimit';
import { patchPlayerWithMetrics, insertTransactionWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { incrementMarketCount } from './lib/aggregations';
import { setVehicleListingAvailability } from './lib/vehicleAvailability';
import { insertNotification } from './lib/commonCounters';
import { synthesizeCondition } from './lib/inspection';
import { vehiclePartIds } from '../shared/vehicleParts';
import { buildListingSearchTokens } from '../shared/search';
import { quickSellPrice } from '../shared/quickSell';

type SaleCtx = QueryCtx | MutationCtx;

async function saleBlock(ctx: SaleCtx, vehicle: Doc<'vehicles'>, now: number): Promise<string | null> {
  if (await hasBrokerageSaleLock(ctx, vehicle.gameId)) return 'Bu araç Simsarlık satış görüşmesinde; önce görüşmeyi bitir.';
  if (vehicle.tkTokenPurchasedAt) return 'TK Jetonu koleksiyon aracı satılamaz.';
  if (vehicle.deletionArchiveState) return 'Arşivlenmiş araç satılamaz.';
  const activeListing = await ctx.db.query('listings').withIndex('by_vehicle_status', q =>
    q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first();
  if (activeListing || vehicle.availability?.activeListingGameId) return 'Önce aracın aktif ilanını kaldır.';
  if (vehicle.availability?.activeGalleryDealId) return 'Önce galeri anlaşmasını sonuçlandır.';
  if (vehicle.availability?.activeTradeOfferId && (vehicle.availability.activeTradeExpiresAt ?? Infinity) > now) {
    return 'Önce takas teklifini sonuçlandır.';
  }
  for (const status of ['scheduled', 'live'] as const) {
    const auction = await ctx.db.query('auctions').withIndex('by_vehicleGameId_status', q =>
      q.eq('vehicleGameId', vehicle.gameId).eq('status', status)).first();
    if (auction) return 'Açık artırmadaki araç hızlı satılamaz.';
  }
  const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
  if (condition?.damageClass === 'heavy' || condition?.damageClass === 'total_loss' || (condition?.damagedParts?.length ?? 0) > 0 || vehicle.availability?.hasUnrepairedDamage) {
    return 'Hasarlı aracı önce tamir et veya hurdalık akışını kullan.';
  }
  return null;
}

const quoteValidator = v.union(v.null(), v.object({
  vehicleGameId: v.string(), marketValue: v.number(), amount: v.number(), blockedReason: v.union(v.string(), v.null()),
}));

function lastAcquisitionPrice(vehicle: Doc<'vehicles'>): number | undefined {
  const history = vehicle.ownershipHistory;
  return history[history.length - 1]?.acquiredPrice;
}

export const quote = query({
  args: { vehicleGameId: v.string(), now: v.number() }, returns: quoteValidator,
  handler: async (ctx, { vehicleGameId, now }) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) return null;
    const acquisitionPrice = lastAcquisitionPrice(vehicle);
    const amount = quickSellPrice(vehicle.marketValue, acquisitionPrice);
    const blockedReason = await saleBlock(ctx, vehicle, now) ?? (amount <= 0 ? 'Bu araç için teklif oluşturulamadı.' : null);
    return { vehicleGameId, marketValue: vehicle.marketValue, amount, blockedReason };
  },
});

export const accept = mutation({
  args: { vehicleGameId: v.string(), expectedAmount: v.number(), expectedMarketValue: v.number() },
  returns: v.object({ price: v.number(), listingGameId: v.string() }),
  handler: async (ctx, { vehicleGameId, expectedAmount, expectedMarketValue }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    await checkRateLimit(ctx, player._id, 'quickSell', 3, 60_000);
    const { vehicle } = await assertVehicleAvailable(ctx, vehicleGameId);
    if (vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id || vehicle.deletionArchiveState) {
      throw new Error('Bu araç artık garajında değil.');
    }
    const blockedReason = await saleBlock(ctx, vehicle, Date.now());
    if (blockedReason) throw new Error(blockedReason);
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicleGameId)).unique();
    const acquisitionPrice = lastAcquisitionPrice(vehicle);
    const amount = quickSellPrice(vehicle.marketValue, acquisitionPrice);
    if (amount <= 0 || amount !== expectedAmount || vehicle.marketValue !== expectedMarketValue) {
      throw new Error('Teklif değişti. Güncel tutarı kontrol edip tekrar onayla.');
    }
    const now = Date.now();
    const listingGameId = `quick-system-${crypto.randomUUID()}`;
    const systemName = 'Sistem Pazarı';
    const title = `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`;
    const effectiveCondition = condition ?? synthesizeCondition({ gameId: vehicle.gameId, rarity: vehicle.rarity, mileage: vehicle.mileage, category: vehicle.category });
    if (!condition) await ctx.db.insert('vehicleConditions', { vehicleGameId, ...effectiveCondition });
    const bodyParts: Record<string, string> = {};
    for (const part of vehiclePartIds(vehicle.category)) bodyParts[part] = 'original';
    for (const part of effectiveCondition.localPaintedParts ?? []) if (part in bodyParts) bodyParts[part] = 'local_paint';
    for (const part of effectiveCondition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
    for (const part of effectiveCondition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';

    await patchPlayerWithMetrics(ctx, player, {
      balance: player.balance + amount,
      showcaseVehicleIds: player.showcaseVehicleIds.filter(id => id !== vehicleGameId),
    });
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle, eventKey: `${vehicleGameId}:quick-sale:${listingGameId}`,
      ownerType: 'system', ownerId: 'system-market', ownerName: systemName,
      acquiredAt: now, acquiredPrice: amount, source: 'quick_sale',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, { ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system', ownerId: 'system-market', ownerName: systemName,
      ownershipSummaryVersion: 1, ownershipEventsVersion: 1,
      lastSalePrice: amount, ownershipHistory,
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    await insertTransactionWithMetrics(ctx, {
      listingGameId: `QUICK-${listingGameId}`, vehicleGameId,
      buyerType: 'system', buyerId: 'system-market', buyerName: systemName,
      sellerType: 'player', sellerId: player._id, sellerName: player.displayName,
      price: amount, source: 'quick_sale', vehicleTitle: title, vehicleBrand: vehicle.brand,
      vehiclePhotoStorageId: vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId,
      sellerAccounting: { acquisition: acquisitionPrice ?? vehicle.lastSalePrice,
        saleFees: 0, proceeds: amount, margin: amount - (acquisitionPrice ?? vehicle.lastSalePrice) },
      completedAt: now,
    });
    const photoId = vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId;
    await ctx.db.insert('listings', {
      gameId: listingGameId, vehicleGameId, brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
      year: vehicle.year, mileage: vehicle.mileage, price: vehicle.marketValue,
      location: player.city, sellerType: 'system', sellerId: 'system-market', sellerName: systemName,
      sellerRating: 5, status: 'active', featured: false,
      fuel: vehicle.fuel, transmission: vehicle.transmission, color: vehicle.color,
      category: vehicle.category, categoryLabel: vehicle.categoryLabel, bodyType: vehicle.bodyType,
      model3d: vehicle.model3d, usageLabel: vehicle.usageLabel, description: vehicle.description,
      rarity: vehicle.rarity, specialName: vehicle.specialName, serialNumber: vehicle.serialNumber,
      mediaCount: photoId ? 1 : undefined, mediaStorageIds: photoId ? [photoId] : undefined,
      specifications: vehicle.specifications,
      sellerDeclaration: { bodyParts, damageRecordClaim: effectiveCondition.damageRecord,
        airbagClaim: effectiveCondition.airbagStatus, description: vehicle.description ?? '' },
      postedAtLabel: 'Şimdi', publishedAt: now,
      searchTokens: buildListingSearchTokens([listingGameId, vehicleGameId, title, vehicle.brand, vehicle.model,
        vehicle.trim, vehicle.year, vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
        vehicle.categoryLabel, vehicle.bodyType, player.city, systemName]),
    });
    await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category, 'system');
    await setVehicleListingAvailability(ctx, vehicleGameId, listingGameId);
    await insertNotification(ctx, { playerId: player._id, listingGameId, type: 'sale',
      title: 'Hızlı satış tamamlandı',
      message: `${title} ${new Intl.NumberFormat('tr-TR').format(amount)} ₺ karşılığında sisteme satıldı.`,
      read: false, createdAt: now });
    return { price: amount, listingGameId };
  },
});
