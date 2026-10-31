import { v } from 'convex/values';
import { internalMutation } from './functions';
import { recordAdminAction } from './lib/admin';
import { setListingStatus, incrementMarketCount } from './lib/aggregations';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { setVehicleListingAvailability } from './lib/vehicleAvailability';
import { enqueueListingReportCleanup } from './lib/listingReportCleanup';
import { buildListingSearchTokens } from '../shared/search';
import { vehiclePartIds } from '../shared/vehicleParts';
import { adminSystemListingPrice } from '../shared/adminSystemListingPrice';
import { internal } from './_generated/api';
import { internalQuery } from './_generated/server';

export const garagePage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ gameIds: v.array(v.string()), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { cursor }) => {
    const owner = await ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', 'admin_tk')).unique();
    if (!owner || owner.role !== 'owner') throw new Error('admin_tk owner hesabı bulunamadı.');
    const page = await ctx.db.query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', owner._id).eq('deletionArchiveState', undefined))
      .filter((q) => q.eq(q.field('ownerType'), 'player'))
      .paginate({ cursor, numItems: 50 });
    return { gameIds: page.page.map((vehicle) => vehicle.gameId),
      continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

export const transferPurchased = internalMutation({
  args: { transactionId: v.id('transactions') },
  returns: v.null(),
  handler: async (ctx, { transactionId }) => {
    const transaction = await ctx.db.get(transactionId);
    if (!transaction || transaction.buyerType !== 'player'
      || ['scrap', 'quick_sale', 'admin_grant'].includes(transaction.source)) return null;
    const owner = await ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', 'admin_tk')).unique();
    if (!owner || owner.role !== 'owner' || transaction.buyerId !== owner._id) return null;
    const vehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', transaction.vehicleGameId)).unique();
    if (vehicle?.ownerType !== 'player' || vehicle.ownerId !== owner._id) return null;
    const result: { result: 'transferred' | 'already_transferred' | 'blocked'; reason?: string } =
      await ctx.runMutation(internal.adminGarageMarketMove.transferOne,
        { vehicleGameId: vehicle.gameId, acquisitionId: transactionId });
    if (result.result === 'blocked') {
      console.error(`admin_tk otomatik ilan engellendi: ${vehicle.gameId}: ${result.reason}`);
    }
    return null;
  },
});

// One vehicle per transaction keeps the ownership, listing, and counters atomic.
// This is an operator-only migration; it is deliberately not a public mutation.
export const transferOne = internalMutation({
  args: { vehicleGameId: v.string(), acquisitionId: v.optional(v.id('transactions')) },
  returns: v.object({
    result: v.union(v.literal('transferred'), v.literal('already_transferred'), v.literal('blocked')),
    listingGameId: v.optional(v.string()),
    reason: v.optional(v.string()),
  }),
  handler: async (ctx, { vehicleGameId, acquisitionId }) => {
    const owner = await ctx.db.query('players')
      .withIndex('by_username', (q) => q.eq('username', 'admin_tk')).unique();
    if (!owner || owner.role !== 'owner') throw new Error('admin_tk owner hesabı bulunamadı.');
    const vehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId)).unique();
    if (!vehicle) return { result: 'blocked' as const, reason: 'Araç bulunamadı.' };

    const activeListings = await ctx.db.query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'active')).take(2);
    if (vehicle.ownerType === 'system' && vehicle.ownerId === 'system-market') {
      const systemListing = activeListings.find((listing) => listing.sellerType === 'system' && listing.sellerId === 'system-market');
      return systemListing
        ? { result: 'already_transferred' as const, listingGameId: systemListing.gameId }
        : { result: 'blocked' as const, reason: 'Araç sistemde, ancak aktif sistem ilanı yok.' };
    }
    if (vehicle.ownerType !== 'player' || vehicle.ownerId !== owner._id || vehicle.deletionArchiveState) {
      return { result: 'blocked' as const, reason: 'Araç artık admin_tk aktif garajında değil.' };
    }
    if (vehicle.tkTokenPurchasedAt || vehicle.tkTokenPrice || vehicle.tkTokenListed) {
      return { result: 'blocked' as const, reason: 'TK Jetonu aracı normal pazarda satılamaz.' };
    }
    if (activeListings.length > 1) return { result: 'blocked' as const, reason: 'Birden fazla aktif ilan var.' };
    const previousListing = activeListings[0];
    if (previousListing && (previousListing.sellerType !== 'player' || previousListing.sellerId !== owner._id)) {
      return { result: 'blocked' as const, reason: 'Aktif ilan farklı bir satıcıya ait.' };
    }
    const availability = vehicle.availabilityVersion === 1 ? vehicle.availability : undefined;
    if (availability?.activeGalleryDealId || availability?.activeTradeOfferId) {
      return { result: 'blocked' as const, reason: 'Aktif galeri anlaşması veya takas teklifi var.' };
    }
    // Legacy rows may not have the denormalized availability state yet.
    for (const status of ['pending', 'countered'] as const) {
      for (const initiatedBy of ['seller', 'gallery'] as const) {
        const deal = await ctx.db.query('galleryDeals')
          .withIndex('by_vehicle_status_initiatedBy', (q) =>
            q.eq('vehicleGameId', vehicleGameId).eq('status', status).eq('initiatedBy', initiatedBy)).first();
        if (deal) return { result: 'blocked' as const, reason: 'Aktif galeri anlaşması var.' };
      }
    }

    const condition = await ctx.db.query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).unique();
    if (!condition) return { result: 'blocked' as const, reason: 'Araç kondisyon kaydı yok.' };
    if (vehicle.availability?.partsOnly) return { result: 'blocked' as const, reason: 'Parçalık araç normal pazarda satılamaz.' };
    if (!Number.isFinite(vehicle.marketValue) || vehicle.marketValue <= 0) {
      return { result: 'blocked' as const, reason: 'Geçerli piyasa değeri yok.' };
    }

    const catalog = await ctx.db.query('vehicleCatalog')
      .withIndex('by_brand_and_model', (q) => q.eq('brand', vehicle.brand).eq('model', vehicle.model)).first();
    const photos = previousListing?.mediaStorageIds?.length
      ? previousListing.mediaStorageIds
      : catalog?.photos?.length ? catalog.photos
        : vehicle.showcasePhotoStorageId ? [vehicle.showcasePhotoStorageId]
          : vehicle.acquisitionPhotoStorageId ? [vehicle.acquisitionPhotoStorageId] : undefined;
    const now = Date.now();
    const price = adminSystemListingPrice(vehicle.marketValue, condition);
    const baseListingGameId = `system-admin-${vehicle.gameId.toLowerCase()}`;
    const listingGameId = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', baseListingGameId)).first()
      ? `${baseListingGameId}-${acquisitionId ?? now}` : baseListingGameId;
    if (await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).first()) {
      return { result: 'blocked' as const, reason: 'Hedef ilan kimliği zaten kullanılıyor.' };
    }

    if (previousListing) {
      await setListingStatus(ctx, previousListing._id, 'closed');
      await rejectActiveOffers(ctx, previousListing.gameId, now);
      await enqueueListingReportCleanup(ctx, previousListing.gameId);
    }
    // Closing an existing player listing updates garage-capacity counters.
    // Read the fresh vehicle state so ownership transfer cannot count that change twice.
    const currentVehicle = await ctx.db.get(vehicle._id);
    if (!currentVehicle) throw new Error('Araç aktarım sırasında kayboldu.');
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle,
      eventKey: `${vehicle.gameId}:admin_system_market:${listingGameId}`,
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
      acquiredAt: now, acquiredPrice: 0, source: 'admin',
    });
    await recordVehicleOwnershipChange(ctx, currentVehicle, {
      ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined,
      availability: { ...(currentVehicle.availability ?? {
        hasUnrepairedDamage: (condition.damagedParts?.length ?? 0) > 0, partsOnly: false,
        hasScrapHistory: false, updatedAt: now,
      }), activeListingGameId: undefined },
    });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
      ownershipSummaryVersion: 1, ownershipEventsVersion: 1, ownershipHistory,
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    if (owner.showcaseVehicleIds.includes(vehicle.gameId)) {
      await ctx.db.patch(owner._id, {
        showcaseVehicleIds: owner.showcaseVehicleIds.filter((id) => id !== vehicle.gameId),
      });
    }

    const bodyParts: Record<string, string> = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
    for (const part of condition.localPaintedParts ?? []) if (part in bodyParts) bodyParts[part] = 'local_paint';
    for (const part of condition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
    for (const part of condition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';
    for (const part of condition.damagedParts ?? []) if (part in bodyParts) bodyParts[part] = 'damaged';
    await ctx.db.insert('listings', {
      gameId: listingGameId, vehicleGameId: vehicle.gameId,
      title: previousListing?.title ?? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
      year: vehicle.year, mileage: vehicle.mileage, price,
      location: previousListing?.location ?? 'Sistem Pazarı',
      sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
      status: 'active', featured: false,
      fuel: vehicle.fuel, transmission: vehicle.transmission, color: vehicle.color,
      category: vehicle.category, categoryLabel: vehicle.categoryLabel, bodyType: vehicle.bodyType,
      model3d: vehicle.model3d, usageLabel: vehicle.usageLabel, description: vehicle.description,
      rarity: vehicle.rarity, specialName: vehicle.specialName, serialNumber: vehicle.serialNumber,
      specifications: vehicle.specifications,
      mediaStorageIds: photos, mediaCount: photos?.length,
      sellerDeclaration: {
        bodyParts, damageRecordClaim: condition.damageRecord,
        damageRecordKnown: condition.damageRecordKnown, airbagClaim: condition.airbagStatus,
        description: vehicle.description ?? 'Araç kondisyonu sistem kayıtlarından alınmıştır.',
      },
      postedAtLabel: 'Şimdi', publishedAt: now,
      searchTokens: buildListingSearchTokens([
        listingGameId, vehicle.gameId, vehicle.brand, vehicle.model, vehicle.trim,
        vehicle.year, vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
        vehicle.categoryLabel, vehicle.bodyType, 'Sistem Pazarı',
      ]),
    });
    await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category, 'system');
    await setVehicleListingAvailability(ctx, vehicle.gameId, listingGameId);
    await recordAdminAction(ctx, owner, {
      action: 'admin_garage_to_system_market', target: owner,
      detail: `${vehicle.gameId} → ${listingGameId}`, note: 'Mevcut araç sistem pazarına devredildi ve ilana alındı.',
    });
    return { result: 'transferred' as const, listingGameId };
  },
});
