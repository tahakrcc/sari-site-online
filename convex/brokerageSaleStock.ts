import { v } from 'convex/values';
import { internalMutation } from './functions';
import { incrementMarketCount } from './lib/aggregations';
import { recordVehicleOwnershipChange } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { setVehicleListingAvailability } from './lib/vehicleAvailability';
import { buildListingSearchTokens } from '../shared/search';
import { vehiclePartIds } from '../shared/vehicleParts';
import { brokerageDay } from './lib/brokerageDailyLimits';
import { saleStockConditionEligible, saleStockResalePrice } from './lib/brokerageSaleStockRules';

/** A bounded recovery job also covers a missed scheduled run after a deployment. */
export const publishDue = internalMutation({
  args: { stockId: v.optional(v.id('brokerageSystemStock')) }, returns: v.number(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const control = await ctx.db.query('brokerageSearchControl')
      .withIndex('by_key', q => q.eq('key', 'current')).unique();
    const settings = control ? await ctx.db.get(control.settingsVersionId) : null;
    if (!settings || settings.status !== 'published' || settings.settings.saleStockEnabled === false) return 0;
    const day = brokerageDay(now);
    const limit = settings.settings.saleStockDailyLimit ?? 20;
    if (limit <= 0) return 0;
    const listedToday = await ctx.db.query('brokerageSystemStock')
      .withIndex('by_listedDay', q => q.eq('listedDay', day)).take(limit);
    let remaining = limit - listedToday.length;
    if (remaining <= 0) return 0;
    const due = args.stockId
      ? [await ctx.db.get(args.stockId)].filter((stock): stock is NonNullable<typeof stock> =>
        !!stock && stock.status === 'pending' && stock.eligibleAt <= now)
      : await ctx.db.query('brokerageSystemStock')
        .withIndex('by_status_and_eligibleAt', q => q.eq('status', 'pending').lte('eligibleAt', now)).take(Math.min(8, remaining));
    let published = 0;
    for (const stock of due) {
      const vehicle = await ctx.db.query('vehicles')
        .withIndex('by_gameId', q => q.eq('gameId', stock.vehicleGameId)).unique();
      const condition = vehicle ? await ctx.db.query('vehicleConditions')
        .withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique() : null;
      if (!vehicle || vehicle.ownerType !== 'system' || vehicle.ownerId !== 'system-brokerage-stock'
        || vehicle.availability?.activeListingGameId || vehicle.deletionArchiveState
        || !condition || !saleStockConditionEligible(condition, settings.settings)) {
        await ctx.db.patch(stock._id, { status: 'blocked', updatedAt: now });
        continue;
      }
      const price = saleStockResalePrice(vehicle.marketValue, vehicle.lastSalePrice, settings.settings);
      if (price === null) {
        await ctx.db.patch(stock._id, { status: 'blocked', updatedAt: now });
        continue;
      }
      const listingGameId = `BROKERAGE-MARKET-${stock.saleSessionId}`;
      const existing = await ctx.db.query('listings')
        .withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
      if (existing) {
        await ctx.db.patch(stock._id, { status: 'listed', listingGameId, listedDay: day, updatedAt: now });
        remaining--;
        continue;
      }
      const bodyParts: Record<string, string> = Object.fromEntries(vehiclePartIds(vehicle.category)
        .map(part => [part, 'original']));
      for (const part of condition?.paintedParts ?? []) if (part in bodyParts) bodyParts[part] = 'painted';
      for (const part of condition?.replacedParts ?? []) if (part in bodyParts) bodyParts[part] = 'replaced';
      const ownershipHistory = await recordOwnershipTransition(ctx, { vehicle,
        eventKey: `${vehicle.gameId}:brokerage-market:${stock.saleSessionId}`,
        ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
        acquiredAt: now, acquiredPrice: vehicle.lastSalePrice, source: 'system_replenishment' });
      await recordVehicleOwnershipChange(ctx, vehicle, { ownerType: 'system', ownerId: 'system-market' });
      await ctx.db.patch(vehicle._id, { ownerId: 'system-market', ownerName: 'Sistem Pazarı',
        ownershipSummaryVersion: 1, ownershipEventsVersion: 1, ownershipHistory });
      const mediaStorageIds = vehicle.showcasePhotoStorageId ? [vehicle.showcasePhotoStorageId]
        : vehicle.acquisitionPhotoStorageId ? [vehicle.acquisitionPhotoStorageId] : undefined;
      await ctx.db.insert('listings', { gameId: listingGameId, vehicleGameId: vehicle.gameId,
        title: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
        brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
        year: vehicle.year, mileage: vehicle.mileage, price, location: 'Sistem Pazarı',
        sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
        status: 'active', featured: false,
        fuel: vehicle.fuel, transmission: vehicle.transmission, color: vehicle.color,
        category: vehicle.category, categoryLabel: vehicle.categoryLabel, bodyType: vehicle.bodyType,
        model3d: vehicle.model3d, usageLabel: vehicle.usageLabel,
        description: 'Araç kondisyonu sistem kayıtlarından alınmıştır.',
        rarity: vehicle.rarity, specialName: vehicle.specialName, serialNumber: vehicle.serialNumber,
        specifications: vehicle.specifications, mediaStorageIds, mediaCount: mediaStorageIds?.length,
        sellerDeclaration: { bodyParts, damageRecordClaim: condition?.damageRecord,
          damageRecordKnown: condition?.damageRecordKnown, airbagClaim: condition?.airbagStatus,
          description: 'Araç kondisyonu sistem kayıtlarından alınmıştır.' },
        postedAtLabel: 'Şimdi', publishedAt: now,
        searchTokens: buildListingSearchTokens([listingGameId, vehicle.gameId, vehicle.brand,
          vehicle.model, vehicle.trim, vehicle.year, vehicle.mileage, vehicle.fuel,
          vehicle.transmission, vehicle.color, vehicle.categoryLabel, vehicle.bodyType, 'Sistem Pazarı']) });
      await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category, 'system');
      await setVehicleListingAvailability(ctx, vehicle.gameId, listingGameId);
      await ctx.db.patch(stock._id, { status: 'listed', listingGameId, listedDay: day, updatedAt: now });
      published++;
      remaining--;
    }
    return published;
  },
});
