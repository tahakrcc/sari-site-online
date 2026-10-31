import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { mutation } from './functions';
import { currentPlayer, requirePlayer, assertPlayerCanTrade } from './lib/players';
import { assertGalleryInventorySpace, transferVehicle } from './lib/trade';
import { changeTkBalance } from './lib/weeklyBrandCore';
import { tkFeatureEnabled } from './lib/weeklyBrandCore';
import { insertVehicleWithMetrics } from './lib/metrics';
import { makeCollectibleSerialNumber, makeSerialNumber } from './lib/tkShopSerial';

const itemValidator = v.object({
  gameId: v.string(), brand: v.string(), model: v.string(), trim: v.string(),
  offerId: v.optional(v.id('tkShopOffers')), remaining: v.optional(v.number()),
  rarity: v.string(), specialName: v.optional(v.string()), serialNumber: v.optional(v.string()),
  collectibleOnly: v.optional(v.boolean()),
  price: v.number(), requiredSeals: v.number(), model3d: v.optional(v.string()),
  photoUrl: v.optional(v.string()),
  available: v.boolean(),
});

export const summary = query({
  args: { refreshKey: v.optional(v.number()) },
  returns: v.object({ enabled: v.boolean(), balance: v.number(), seals: v.number(), playerId: v.optional(v.id('players')) }),
  handler: async (ctx, args) => {
    void args.refreshKey;
    const player = await currentPlayer(ctx);
    const [wallet, enabled] = await Promise.all([
      player ? ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique() : Promise.resolve(null),
      tkFeatureEnabled(ctx),
    ]);
    return { enabled, balance: wallet?.balance ?? 0, seals: wallet?.seals ?? 0, playerId: player?._id };
  },
});

export const offerCatalogPaged = query({
  args: { refreshKey: v.optional(v.number()), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(itemValidator),
  handler: async (ctx, args) => {
    void args.refreshKey;
    if (!await tkFeatureEnabled(ctx)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db.query('tkShopOffers')
      .withIndex('by_published', q => q.eq('published', true))
      .order('desc')
      .paginate(args.paginationOpts);
    const now = Date.now();
    const page = await Promise.all(result.page.map(async row => ({ gameId: `offer:${row._id}`, offerId: row._id, remaining: row.stock - row.sold,
        brand: row.vehicle.brand, model: row.vehicle.model, trim: row.vehicle.trim,
        rarity: row.vehicle.rarity, specialName: row.vehicle.specialName,
        serialNumber: row.collectibleOnly ? makeCollectibleSerialNumber(row.sold + 1) : makeSerialNumber(row.sold + 1, row.stock, row.vehicle.rarity),
        collectibleOnly: row.collectibleOnly,
        price: row.price, requiredSeals: row.requiredSeals, model3d: row.vehicle.model3d,
        available: row.sold < row.stock &&
          (row.startsAt === undefined || row.startsAt <= now) &&
          (row.endsAt === undefined || row.endsAt > now),
        photoUrl: (await ctx.storage.getUrl(row.vehicle.photoStorageId)) ?? undefined })));
    return { ...result, page };
  },
});

export const vehicleCatalogPaged = query({
  args: { refreshKey: v.optional(v.number()), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(itemValidator),
  handler: async (ctx, args) => {
    void args.refreshKey;
    if (!await tkFeatureEnabled(ctx)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db.query('vehicles')
      .withIndex('by_tkTokenListed_price', q => q.eq('tkTokenListed', true).gt('tkTokenPrice', 0))
      .order('desc')
      .paginate(args.paginationOpts);
    const page = await Promise.all(result.page.map(async row => ({ gameId: row.gameId, offerId: undefined, remaining: undefined,
        brand: row.brand, model: row.model, trim: row.trim,
        rarity: row.rarity ?? 'rare', specialName: row.specialName, serialNumber: row.serialNumber,
        collectibleOnly: row.collectibleOnly,
        price: row.tkTokenPrice!, requiredSeals: row.tkRequiredSeals ?? 0, model3d: row.model3d,
        available: row.ownerType === 'system',
        photoUrl: row.acquisitionPhotoStorageId
          ? (await ctx.storage.getUrl(row.acquisitionPhotoStorageId)) ?? undefined
          : undefined })));
    return { ...result, page };
  },
});

export const buyOffer = mutation({
  args: { offerId: v.id('tkShopOffers') },
  returns: v.object({ vehicleGameId: v.string(), serialNumber: v.string(), balance: v.number() }),
  handler: async (ctx, { offerId }) => {
    const player = await requirePlayer(ctx);
    if (!await tkFeatureEnabled(ctx)) throw new Error('TK Jetonu mağazası şu anda kapalı.');
    assertPlayerCanTrade(player);
    if (player.role !== 'player') throw new Error('Koleksiyon mağazası oyuncular içindir.');
    const offer = await ctx.db.get(offerId);
    const now = Date.now();
    if (!offer || !offer.published || offer.sold >= offer.stock ||
      (offer.startsAt !== undefined && offer.startsAt > now) ||
      (offer.endsAt !== undefined && offer.endsAt <= now)) throw new Error('Bu koleksiyon serisi artık satışta değil.');
    const previousPurchase = await ctx.db.query('tkShopSales')
      .withIndex('by_offer_player', q => q.eq('offerId', offerId).eq('playerId', player._id))
      .first();
    if (previousPurchase) throw new Error('Bu koleksiyon modelinden hesabınla zaten bir araç aldın.');
    const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    if ((wallet?.seals ?? 0) < offer.requiredSeals) throw new Error('Bu araç için gereken haftalık mühürlerin henüz yok.');
    if ((wallet?.balance ?? 0) < offer.price) throw new Error('TK Jetonu bakiyen yetersiz.');
    await assertGalleryInventorySpace(ctx, player);
    let vehicleGameId = '';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
      const candidate = `SSO-${token.slice(0, 4)}-${token.slice(4, 8)}`;
      if (!await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', candidate)).unique()) { vehicleGameId = candidate; break; }
    }
    if (!vehicleGameId) throw new Error('Benzersiz araç kimliği üretilemedi.');
    const balance = await changeTkBalance(ctx, { playerId: player._id,
      eventKey: `tk:offer:${offerId}:${offer.sold + 1}`, kind: 'collectible_purchase', amount: -offer.price, now });
    if (balance === null) throw new Error('Bu seri numarası daha önce satılmış.');
    const vehicle = offer.vehicle;
    const category = vehicle.category;
    const categoryLabel = ({
      automobile: 'Otomobil', suv: 'Arazi, SUV & Pickup', electric: 'Elektrikli Araçlar',
      motorcycle: 'Motosiklet', marine: 'Deniz Araçları', atv: 'ATV', utv: 'UTV',
      caravan: 'Karavan', classic: 'Klasik Araçlar', commercial: 'Ticari Araçlar',
    } as Record<string, string>)[category] ?? 'Vasıta';
    const serialNumber = offer.collectibleOnly
      ? makeCollectibleSerialNumber(offer.sold + 1)
      : makeSerialNumber(offer.sold + 1, offer.stock, vehicle.rarity);
    const vehicleId = await insertVehicleWithMetrics(ctx, {
      gameId: vehicleGameId, brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
      year: vehicle.year, mileage: vehicle.mileage, color: vehicle.color, colorName: vehicle.colorName,
      fuel: vehicle.fuel, transmission: vehicle.transmission, marketValue: vehicle.marketValue,
      lastSalePrice: vehicle.marketValue, rarity: vehicle.rarity, specialName: vehicle.specialName,
      collectionKey: offer.collectionKey, collectibleOnly: offer.collectibleOnly,
      editionNumber: offer.sold + 1, editionSize: offer.stock,
      serialNumber,
      tkTokenPrice: offer.price, tkRequiredSeals: offer.requiredSeals, tkTokenListed: false,
      category, categoryLabel, bodyType: vehicle.bodyType, model3d: vehicle.model3d,
      acquisitionPhotoStorageId: vehicle.photoStorageId,
      usageLabel: offer.collectibleOnly ? undefined : `${vehicle.mileage.toLocaleString('tr-TR')} km`,
      specifications: offer.collectibleOnly ? [] : [
        { group: 'Motor ve Performans', label: 'Motor gücü', value: `${vehicle.motorPower} hp` },
        { group: 'Motor ve Performans', label: 'Motor hacmi', value: vehicle.fuel === 'Elektrik' ? 'Elektrikli motor' : `${vehicle.engineVolume} cc` },
        { group: 'Motor ve Performans', label: 'Çekiş', value: vehicle.traction },
      ],
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
      ownershipHistory: [{ id: `own-${vehicleGameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: vehicle.marketValue }],
      createdAt: now,
    });
    await ctx.db.insert('vehicleConditions', { vehicleGameId, ...vehicle.condition });
    const created = await ctx.db.get(vehicleId);
    if (!created) throw new Error('Araç oluşturulamadı.');
    await transferVehicle(ctx, created, player, 0, now);
    await ctx.db.patch(vehicleId, { tkTokenPurchasedAt: now });
    await ctx.db.patch(offerId, { sold: offer.sold + 1, updatedAt: now });
    await ctx.db.insert('tkShopSales', { offerId, playerId: player._id, vehicleGameId, serialNumber, price: offer.price, purchasedAt: now });
    const stats = await ctx.db.query('tkShopStats').withIndex('by_key', q => q.eq('key', 'tk-shop')).unique();
    if (stats) await ctx.db.patch(stats._id, { sales: stats.sales + 1, spentTokens: stats.spentTokens + offer.price, updatedAt: now });
    else await ctx.db.insert('tkShopStats', { key: 'tk-shop', sales: 1, spentTokens: offer.price, updatedAt: now });
    return { vehicleGameId, serialNumber, balance };
  },
});

export const buy = mutation({
  args: { vehicleGameId: v.string() },
  returns: v.object({ vehicleGameId: v.string(), balance: v.number() }),
  handler: async (ctx, { vehicleGameId }) => {
    const player = await requirePlayer(ctx);
    if (!await tkFeatureEnabled(ctx)) throw new Error('TK Jetonu mağazası şu anda kapalı.');
    assertPlayerCanTrade(player);
    if (player.role !== 'player') throw new Error('Koleksiyon mağazası oyuncular içindir.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
    if (!vehicle || !vehicle.tkTokenListed || vehicle.ownerType !== 'system' || !vehicle.tkTokenPrice) {
      throw new Error('Bu koleksiyon aracı artık satışta değil.');
    }
    const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    if ((wallet?.seals ?? 0) < (vehicle.tkRequiredSeals ?? 0)) throw new Error('Bu araç için gereken haftalık mühürlerin henüz yok.');
    if ((wallet?.balance ?? 0) < vehicle.tkTokenPrice) throw new Error('TK Jetonu bakiyen yetersiz.');
    await assertGalleryInventorySpace(ctx, player);
    const now = Date.now();
    const balance = await changeTkBalance(ctx, { playerId: player._id,
      eventKey: `tk:buy:${vehicle.gameId}`, kind: 'collectible_purchase', amount: -vehicle.tkTokenPrice, now });
    if (balance === null) throw new Error('Bu araç daha önce satın alınmış.');
    await transferVehicle(ctx, vehicle, player, 0, now);
    await ctx.db.patch(vehicle._id, { tkTokenListed: false, tkTokenPurchasedAt: now });
    await ctx.db.insert('tkShopSales', { playerId: player._id, vehicleGameId, serialNumber: vehicle.serialNumber,
      price: vehicle.tkTokenPrice, purchasedAt: now });
    const stats = await ctx.db.query('tkShopStats').withIndex('by_key', q => q.eq('key', 'tk-shop')).unique();
    if (stats) await ctx.db.patch(stats._id, { sales: stats.sales + 1, spentTokens: stats.spentTokens + vehicle.tkTokenPrice, updatedAt: now });
    else await ctx.db.insert('tkShopStats', { key: 'tk-shop', sales: 1, spentTokens: vehicle.tkTokenPrice, updatedAt: now });
    return { vehicleGameId, balance };
  },
});
