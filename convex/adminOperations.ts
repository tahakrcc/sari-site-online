import { mutation } from './functions';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { v } from 'convex/values';
import { query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { insertTransactionWithMetrics, insertVehicleWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { adjustPromotionBalance, availablePromotionBalance, insertNotification } from './lib/commonCounters';
import { changeTkBalance } from './lib/weeklyBrandCore';
import { notify } from './lib/notify';
import { PROMOTION_DURATION_HOURS } from '../shared/promotionConfig';

const cleanReason = (value: string) => {
  const reason = value.trim().slice(0, 200);
  if (reason.length < 3) throw new Error('İşlem nedeni en az 3 karakter olmalıdır.');
  return reason;
};

const cleanKey = (value: string) => {
  const key = value.trim();
  if (key.length < 8 || key.length > 100) throw new Error('Geçersiz idempotency anahtarı.');
  return key;
};

const assertActiveTarget = (target: Doc<'players'> | null) => {
  if (!target) throw new Error('Oyuncu bulunamadı.');
  if (target.deletionRequestedAt || target.accountStatus === 'deletion_pending' || target.accountStatus === 'deleted') {
    throw new Error('Kapalı veya silinmiş oyuncunun garajı değiştirilemez.');
  }
  return target;
};

const partyValidator = v.object({ id: v.union(v.id('players'), v.null()), name: v.string() });
const transactionRowValidator = v.object({
  id: v.id('transactions'), listingGameId: v.string(), vehicleGameId: v.string(), buyer: partyValidator, seller: partyValidator,
  price: v.number(), source: v.union(v.literal('listing'), v.literal('offer'), v.literal('direct'), v.literal('consignment'), v.literal('scrap'), v.literal('quick_sale'), v.literal('trade'), v.literal('admin_grant'), v.literal('auction'), v.literal('brokerage')), completedAt: v.number(),
});
const garageRowValidator = v.object({
  id: v.string(), brand: v.string(), model: v.string(), trim: v.string(), year: v.number(), mileage: v.number(), marketValue: v.number(), rarity: v.string(),
});
const catalogOptionValidator = v.object({ id: v.id('vehicleCatalog'), brand: v.string(), model: v.string(), category: v.string(), years: v.array(v.number()) });
const storePurchaseRowValidator = v.object({
  id: v.id('storePurchases'), playerId: v.id('players'), playerName: v.string(), username: v.string(),
  platform: v.union(v.literal('ios'), v.literal('android')), productId: v.string(), coins: v.number(),
  bonusPromotionCount: v.number(), status: v.union(v.literal('granted'), v.literal('refunded')),
  environment: v.optional(v.string()), verifiedAt: v.number(), refundedAt: v.optional(v.number()),
  finalizationStatus: v.optional(v.union(v.literal('not_required'), v.literal('pending'), v.literal('completed'), v.literal('failed'))),
  finalizationAttempts: v.optional(v.number()), finalizationError: v.optional(v.string()),
});
const adminActionRowValidator = v.object({
  id: v.id('adminActions'), action: v.string(), adminName: v.string(), targetName: v.optional(v.string()),
  amount: v.optional(v.number()), detail: v.optional(v.string()), note: v.optional(v.string()), createdAt: v.number(),
});

async function playerParty(ctx: QueryCtx, type: 'player' | 'system', id: string, storedName: string) {
  if (type !== 'player' || id.startsWith('deleted:')) return { id: null, name: type === 'player' ? 'Hesap kaldırıldı' : storedName };
  try {
    const player = await ctx.db.get(id as Id<'players'>);
    if (!player || player.accountStatus === 'deleted') return { id: null, name: 'Hesap kaldırıldı' };
    return { id: player._id, name: player.displayName };
  } catch {
    return { id: null, name: 'Hesap kaldırıldı' };
  }
}

async function transactionRow(ctx: QueryCtx, tx: Doc<'transactions'>) {
  const [buyer, seller] = await Promise.all([
    playerParty(ctx, tx.buyerType, tx.buyerId, tx.buyerName),
    playerParty(ctx, tx.sellerType, tx.sellerId, tx.sellerName),
  ]);
  return {
    id: tx._id,
    listingGameId: tx.listingGameId,
    vehicleGameId: tx.vehicleGameId,
    buyer,
    seller,
    price: tx.price,
    source: tx.source,
    completedAt: tx.completedAt,
  };
}

export const transactionsPaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    buyerId: v.optional(v.id('players')),
    sellerId: v.optional(v.id('players')),
    listingGameId: v.optional(v.string()),
    vehicleGameId: v.optional(v.string()),
  },
  returns: paginationResultValidator(transactionRowValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const base = args.buyerId
      ? ctx.db.query('transactions').withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', args.buyerId!)).order('desc')
      : args.sellerId
        ? ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', args.sellerId!)).order('desc')
        : args.listingGameId
          ? ctx.db.query('transactions').withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', args.listingGameId!)).order('desc')
          : args.vehicleGameId
            ? ctx.db.query('transactions').withIndex('by_vehicle_completedAt', (q) => q.eq('vehicleGameId', args.vehicleGameId!)).order('desc')
            : ctx.db.query('transactions').withIndex('by_completedAt').order('desc');
    const page = await base.paginate(args.paginationOpts);
    const filtered = page.page.filter((tx) =>
      (!args.buyerId || tx.buyerId === args.buyerId) &&
      (!args.sellerId || tx.sellerId === args.sellerId) &&
      (!args.listingGameId || tx.listingGameId === args.listingGameId) &&
      (!args.vehicleGameId || tx.vehicleGameId === args.vehicleGameId));
    return { ...page, page: await Promise.all(filtered.map((tx) => transactionRow(ctx, tx))) };
  },
});

export const storePurchasesPaged = query({
  args: { paginationOpts: paginationOptsValidator, playerId: v.optional(v.id('players')) },
  returns: paginationResultValidator(storePurchaseRowValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const page = args.playerId
      ? await ctx.db.query('storePurchases').withIndex('by_player_and_verifiedAt', (q) => q.eq('playerId', args.playerId!)).order('desc').paginate(args.paginationOpts)
      : await ctx.db.query('storePurchases').withIndex('by_verifiedAt').order('desc').paginate(args.paginationOpts);
    const rows = await Promise.all(page.page.map(async (purchase) => {
      const player = await ctx.db.get(purchase.playerId);
      return {
        id: purchase._id,
        playerId: purchase.playerId,
        playerName: player?.displayName ?? 'Silinmiş hesap',
        username: player?.username ?? 'silinmis-hesap',
        platform: purchase.platform,
        productId: purchase.productId,
        coins: purchase.coins,
        bonusPromotionCount: purchase.bonusPromotionCount,
        status: purchase.status,
        environment: purchase.environment,
        verifiedAt: purchase.verifiedAt,
        refundedAt: purchase.refundedAt,
        finalizationStatus: purchase.serverFinalizationStatus,
        finalizationAttempts: purchase.serverFinalizationAttempts,
        finalizationError: purchase.serverFinalizationError,
      };
    }));
    return { ...page, page: rows };
  },
});

export const adminActionsPaged = query({
  args: { paginationOpts: paginationOptsValidator, targetPlayerId: v.optional(v.id('players')) },
  returns: paginationResultValidator(adminActionRowValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = args.targetPlayerId
      ? await ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', args.targetPlayerId!)).order('desc').paginate(args.paginationOpts)
      : await ctx.db.query('adminActions').withIndex('by_created').order('desc').paginate(args.paginationOpts);
    return { ...result, page: result.page.map((action) => ({
      id: action._id,
      action: action.action,
      adminName: action.adminName,
      targetName: action.targetName,
      amount: action.amount,
      detail: action.detail,
      note: action.note,
      createdAt: action.createdAt,
    })) };
  },
});

export const playerGaragePaged = query({
  args: { playerId: v.id('players'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(garageRowValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const page = await ctx.db.query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', args.playerId).eq('deletionArchiveState', undefined))
      .order('desc').paginate(args.paginationOpts);
    return { ...page, page: page.page.map((vehicle) => ({
      id: vehicle.gameId, brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
      year: vehicle.year, mileage: vehicle.mileage, marketValue: vehicle.marketValue, rarity: vehicle.rarity,
    })) };
  },
});

export const playerResources = query({
  args: { playerId: v.id('players') },
  returns: v.object({ tkTokens: v.number(), seals: v.number(), promotionTokens: v.number() }),
  handler: async (ctx, { playerId }) => {
    await requireAdmin(ctx);
    const [wallet, promotionTokens] = await Promise.all([
      ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', playerId)).unique(),
      availablePromotionBalance(ctx, playerId),
    ]);
    return { tkTokens: wallet?.balance ?? 0, seals: wallet?.seals ?? 0, promotionTokens };
  },
});

export const grantPlayerResource = mutation({
  args: {
    playerId: v.id('players'),
    resource: v.union(v.literal('tk_token'), v.literal('seal'), v.literal('promotion_token')),
    amount: v.number(), reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = assertActiveTarget(await ctx.db.get(args.playerId));
    const reason = cleanReason(args.reason);
    const max = args.resource === 'tk_token' ? 100_000 : args.resource === 'seal' ? 100 : 20;
    if (!Number.isSafeInteger(args.amount) || args.amount < 1 || args.amount > max) {
      throw new Error(`Miktar 1–${max} arasında tam sayı olmalıdır.`);
    }
    const now = Date.now();
    if (args.resource === 'tk_token') {
      await changeTkBalance(ctx, {
        playerId: target._id, eventKey: `tk:admin:${crypto.randomUUID()}`,
        kind: 'admin_grant', amount: args.amount, now,
      });
    } else if (args.resource === 'seal') {
      const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', target._id)).unique();
      const seals = (wallet?.seals ?? 0) + args.amount;
      if (!Number.isSafeInteger(seals)) throw new Error('Mühür bakiyesi geçersiz.');
      if (wallet) await ctx.db.patch(wallet._id, { seals, updatedAt: now });
      else await ctx.db.insert('tkWallets', { playerId: target._id, balance: 0, seals, updatedAt: now });
    } else {
      for (let index = 0; index < args.amount; index += 1) {
        await ctx.db.insert('promotionEntitlements', {
          playerId: target._id, source: 'admin_grant', durationHours: PROMOTION_DURATION_HOURS,
          status: 'available', createdAt: now, balanceCounted: true,
        });
      }
      await adjustPromotionBalance(ctx, target._id, args.amount);
    }
    const label = args.resource === 'tk_token' ? 'TK Jetonu' : args.resource === 'seal' ? 'mühür' : 'öne çıkarma jetonu';
    await recordAdminAction(ctx, admin, {
      action: `admin_grant_${args.resource}`, target, amount: args.amount, note: reason,
    });
    await insertNotification(ctx, {
      playerId: target._id, type: 'admin_resource', title: `${label} hesabına eklendi`,
      message: `Yönetim tarafından +${args.amount} ${label} eklendi. Neden: ${reason}`,
      read: false, createdAt: now,
    });
    return null;
  },
});

export const sendPlayerNotification = mutation({
  args: { playerId: v.id('players'), title: v.string(), message: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = assertActiveTarget(await ctx.db.get(args.playerId));
    const title = args.title.trim();
    const message = args.message.trim();
    if (title.length < 3 || title.length > 80) throw new Error('Bildirim başlığı 3–80 karakter olmalıdır.');
    if (message.length < 3 || message.length > 500) throw new Error('Bildirim metni 3–500 karakter olmalıdır.');
    await notify(ctx, { playerId: target._id, type: 'admin_message', title, message, data: { url: '/notifications' } });
    await recordAdminAction(ctx, admin, {
      action: 'admin_direct_notification', target, detail: title, note: message,
    });
    return null;
  },
});

export const catalogOptions = query({
  args: {},
  returns: v.array(catalogOptionValidator),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').order('desc').take(250);
    return rows.map((row) => ({ id: row._id, brand: row.brand, model: row.model, category: row.category, years: row.yearsData?.map((entry) => entry.year) ?? [] }));
  },
});

async function uniqueVehicleId(ctx: { db: QueryCtx['db'] }) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const gameId = `SSO-${token.slice(0, 4)}-${token.slice(4)}`;
    if (!await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique()) return gameId;
  }
  throw new Error('Benzersiz araç kimliği üretilemedi.');
}

export const addVehicleToGarage = mutation({
  args: {
    playerId: v.id('players'), catalogId: v.id('vehicleCatalog'), year: v.number(), mileage: v.number(),
    trim: v.string(), color: v.string(), colorName: v.string(), reason: v.string(), idempotencyKey: v.string(),
  },
  returns: v.object({ vehicleGameId: v.string(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const reason = cleanReason(args.reason);
    const idempotencyKey = cleanKey(args.idempotencyKey);
    const maxYear = new Date().getUTCFullYear() + 2;
    if (!Number.isInteger(args.year) || args.year < 1950 || args.year > maxYear) throw new Error('Model yılı geçersiz.');
    if (!Number.isInteger(args.mileage) || args.mileage < 0 || args.mileage > 5_000_000) throw new Error('Kilometre geçersiz.');
    const trim = args.trim.trim().slice(0, 50);
    const color = args.color.trim().slice(0, 40);
    const colorName = args.colorName.trim().slice(0, 40);
    if (!trim || !color || !colorName) throw new Error('Paket ve renk alanları zorunludur.');
    const requestFingerprint = JSON.stringify(['add_vehicle', String(args.playerId), String(args.catalogId), args.year, args.mileage, trim, color, colorName, reason]);
    const prior = await ctx.db.query('adminOperationKeys').withIndex('by_admin_key', (q) => q.eq('adminId', admin._id).eq('idempotencyKey', idempotencyKey)).unique();
    if (prior) {
      if (prior.operation !== 'add_vehicle' || prior.requestFingerprint !== requestFingerprint) throw new Error('Idempotency anahtarı farklı bir istek için kullanılmış.');
      return { vehicleGameId: prior.vehicleGameId, duplicate: true };
    }
    const target = assertActiveTarget(await ctx.db.get(args.playerId));
    const catalog = await ctx.db.get(args.catalogId);
    if (!catalog) throw new Error('Katalog modeli bulunamadı.');
    const marketValue = catalog.yearsData?.find((entry) => entry.year === args.year)?.marketValue ?? catalog.baseMarketValue;
    if (!Number.isFinite(marketValue) || marketValue <= 0) throw new Error('Katalog piyasa değeri geçersiz.');
    const now = Date.now();
    const vehicleGameId = await uniqueVehicleId(ctx);
    await insertVehicleWithMetrics(ctx, {
      gameId: vehicleGameId, brand: catalog.brand, model: catalog.model, trim, year: args.year, mileage: args.mileage,
      color, colorName, fuel: catalog.defaultFuel, transmission: catalog.defaultTransmission,
      marketValue, lastSalePrice: marketValue, rarity: 'standard', category: catalog.category,
      categoryLabel: catalog.category, bodyType: catalog.bodyType, model3d: catalog.model3d,
      ownerType: 'player', ownerId: target._id, ownerName: target.displayName,
      ownershipHistory: [{ id: `own-${crypto.randomUUID()}`, ownerType: 'player', ownerId: target._id, ownerName: target.displayName, acquiredAt: now, acquiredPrice: 0 }], createdAt: now,
    });
    await insertTransactionWithMetrics(ctx, {
      listingGameId: `ADMIN-${vehicleGameId}`, vehicleGameId,
      buyerType: 'player', buyerId: target._id, buyerName: target.displayName,
      sellerType: 'system', sellerId: 'system-admin', sellerName: 'Sistem Yönetimi',
      price: 0, source: 'admin_grant', vehicleTitle: `${catalog.brand} ${catalog.model} ${trim}`, vehicleBrand: catalog.brand, completedAt: now,
    });
    await ctx.db.insert('adminOperationKeys', { adminId: admin._id, idempotencyKey, operation: 'add_vehicle', targetPlayerId: target._id, vehicleGameId, requestFingerprint, createdAt: now });
    await recordAdminAction(ctx, admin, { action: 'admin_add_vehicle', target, detail: `${catalog.brand} ${catalog.model} (${vehicleGameId})`, note: reason });
    await ctx.db.insert('vehicleEvents', { vehicleGameId, playerId: target._id, type: 'admin_added', title: 'Admin araç eklemesi', description: reason, createdAt: now });
    await insertNotification(ctx, { playerId: target._id, vehicleGameId, type: 'admin_vehicle_added', title: 'Garajınıza araç eklendi', message: 'Admin tarafından garajınıza araç eklendi', read: false, createdAt: now });
    return { vehicleGameId, duplicate: false };
  },
});

export const archiveGarageVehicle = mutation({
  args: { playerId: v.id('players'), vehicleGameId: v.string(), reason: v.string(), idempotencyKey: v.string() },
  returns: v.object({ vehicleGameId: v.string(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const reason = cleanReason(args.reason);
    const idempotencyKey = cleanKey(args.idempotencyKey);
    const requestFingerprint = JSON.stringify(['archive_vehicle', String(args.playerId), args.vehicleGameId.trim(), reason]);
    const prior = await ctx.db.query('adminOperationKeys').withIndex('by_admin_key', (q) => q.eq('adminId', admin._id).eq('idempotencyKey', idempotencyKey)).unique();
    if (prior) {
      if (prior.operation !== 'archive_vehicle' || prior.requestFingerprint !== requestFingerprint) throw new Error('Idempotency anahtarı farklı bir istek için kullanılmış.');
      return { vehicleGameId: prior.vehicleGameId, duplicate: true };
    }
    const target = assertActiveTarget(await ctx.db.get(args.playerId));
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== target._id || vehicle.deletionArchiveState) throw new Error('Araç bu oyuncunun aktif garajında değil.');
    const activeListing = await ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first();
    if (activeListing) throw new Error('Araç aktif ilandayken kaldırılamaz; önce ilanı kapatın.');
    const [pendingOffer, counteredOffer, pendingDeal, counteredDeal, acceptedConsignment] = await Promise.all([
      ctx.db.query('offers').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'pending')).first(),
      ctx.db.query('offers').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'countered')).first(),
      ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'pending').eq('initiatedBy', 'seller')).first(),
      ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'countered').eq('initiatedBy', 'seller')).first(),
      ctx.db.query('galleryDeals').withIndex('by_vehicle_status_mode', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'accepted').eq('mode', 'consignment')).first(),
    ]);
    if (pendingOffer || counteredOffer) throw new Error('Araçta bekleyen teklif varken kaldırılamaz; teklifleri sonuçlandırın.');
    if (pendingDeal || counteredDeal || acceptedConsignment) {
      throw new Error('Araçta aktif galeri/konsinye süreci varken kaldırılamaz.');
    }
    const now = Date.now();
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle,
      eventKey: `${vehicle.gameId}:admin:${crypto.randomUUID()}`,
      ownerType: 'system',
      ownerId: 'admin-archive',
      ownerName: 'Admin Arşivi',
      acquiredAt: now,
      acquiredPrice: 0,
      source: 'admin',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, {
      ownerType: 'system', ownerId: 'admin-archive', deletionArchiveState: 'admin_removed',
    });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system', ownerId: 'admin-archive', ownerName: 'Admin Arşivi', ownershipHistory,
      deletionArchiveState: 'admin_removed', eligibleForReplenishment: false,
      ownershipSummaryVersion: 1,
      ownershipEventsVersion: 1,
      adminArchiveReason: reason, adminArchivedBy: admin._id, adminArchivedAt: now,
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    await ctx.db.insert('adminOperationKeys', { adminId: admin._id, idempotencyKey, operation: 'archive_vehicle', targetPlayerId: target._id, vehicleGameId: vehicle.gameId, requestFingerprint, createdAt: now });
    await recordAdminAction(ctx, admin, { action: 'admin_archive_vehicle', target, detail: `${vehicle.brand} ${vehicle.model} (${vehicle.gameId})`, note: reason });
    await ctx.db.insert('vehicleEvents', { vehicleGameId: vehicle.gameId, playerId: target._id, type: 'admin_removed', title: 'Admin araç kaldırması', description: reason, createdAt: now });
    await insertNotification(ctx, { playerId: target._id, vehicleGameId: vehicle.gameId, type: 'admin_vehicle_removed', title: 'Garajınızdaki araç kaldırıldı', message: `${vehicle.brand} ${vehicle.model} (${vehicle.gameId}) garajınızdan kaldırıldı. Neden: ${reason}`, read: false, createdAt: now });
    return { vehicleGameId: vehicle.gameId, duplicate: false };
  },
});
