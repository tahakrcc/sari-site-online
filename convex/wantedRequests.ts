import { internalMutation, mutation } from './functions';
import { makeFunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { v } from 'convex/values';
import { query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { currentPlayer, requirePlayer, assertPlayerCanTrade } from './lib/players';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { settleDirectSale } from './lib/trade';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { notify } from './lib/notify';
import { patchPlayerWithMetrics } from './lib/metrics';
import { availableBalance } from './lib/balance';
import { wantedVehicleKey } from '../shared/wantedMatching';
import { wantedPriceRange } from '../shared/wantedPricing';

const DAY = 24 * 60 * 60 * 1000;
const BROWSE_OVERSCAN_FACTOR = 5;
const expireRef = makeFunctionReference<'mutation', { cursor?: string }, { processed: number; isDone: boolean }>('wantedRequests:expireDue');
const expireOneRef = makeFunctionReference<'mutation', { requestId: Id<'wantedRequests'> }, null>('wantedRequests:expireOne');
const item = v.object({
  _id: v.id('wantedRequests'), buyerId: v.id('players'), buyerName: v.string(),
  brand: v.string(), model: v.string(), maxMileage: v.optional(v.number()),
  price: v.number(), note: v.optional(v.string()),
  status: v.union(v.literal('active'), v.literal('closed'), v.literal('fulfilled')),
  closedReason: v.optional(v.union(v.literal('user_cancelled'), v.literal('expired'))),
  closedAt: v.optional(v.number()),
  createdAt: v.number(), expiresAt: v.number(),
});
const offerItem = v.object({
  _id: v.id('wantedOffers'), requestId: v.id('wantedRequests'),
  sellerId: v.id('players'), sellerName: v.string(), vehicleGameId: v.string(), vehicleTitle: v.string(), price: v.number(),
  status: v.union(v.literal('pending'), v.literal('accepted'), v.literal('rejected')),
  createdAt: v.number(),
});
export const priceRange = query({
  args: { brand: v.string(), model: v.string() },
  returns: v.union(v.null(), v.object({ marketValue: v.number(), min: v.number(), max: v.number() })),
  handler: async (ctx, args) => {
    const catalog = await ctx.db.query('vehicleCatalog')
      .withIndex('by_brand_and_model', q => q.eq('brand', args.brand).eq('model', args.model)).unique();
    return catalog ? { marketValue: catalog.baseMarketValue, ...wantedPriceRange(catalog.baseMarketValue) } : null;
  },
});
function publicItem(row: Doc<'wantedRequests'>) {
  return { _id: row._id, buyerId: row.buyerId, buyerName: row.buyerName,
    brand: row.brand, model: row.model, maxMileage: row.maxMileage,
    price: row.price, note: row.note, status: row.status,
    closedReason: row.closedReason, closedAt: row.closedAt,
    createdAt: row.createdAt, expiresAt: row.expiresAt };
}
function publicOffer(row: Doc<'wantedOffers'>) {
  return { _id: row._id, requestId: row.requestId, sellerId: row.sellerId, sellerName: row.sellerName,
    vehicleGameId: row.vehicleGameId, vehicleTitle: row.vehicleTitle, price: row.price, status: row.status,
    createdAt: row.createdAt };
}
function matches(vehicle: Doc<'vehicles'>, request: Doc<'wantedRequests'>) {
  return wantedVehicleKey(vehicle.brand, vehicle.model) === wantedVehicleKey(request.brand, request.model)
    && (request.maxMileage === undefined || vehicle.mileage <= request.maxMileage);
}
async function rejectPendingOffers(ctx: MutationCtx, requestId: Id<'wantedRequests'>) {
  const pending = await ctx.db.query('wantedOffers')
    .withIndex('by_request_status', q => q.eq('requestId', requestId).eq('status', 'pending')).take(30);
  for (const offer of pending) await ctx.db.patch(offer._id, { status: 'rejected' });
}
async function release(
  ctx: MutationCtx,
  request: Doc<'wantedRequests'>,
  status: 'closed' | 'fulfilled',
  closedReason?: 'user_cancelled' | 'expired',
) {
  if (request.status !== 'active') return;
  const buyer = await ctx.db.get(request.buyerId);
  if (!buyer || (buyer.blockedBalance ?? 0) < request.price) throw new Error('Bloke bakiyesi doğrulanamadı.');
  await patchPlayerWithMetrics(ctx, buyer, {
    balance: buyer.balance + request.price,
    blockedBalance: (buyer.blockedBalance ?? 0) - request.price,
  });
  await ctx.db.patch(request._id, {
    status,
    closedReason: status === 'closed' ? closedReason : undefined,
    closedAt: Date.now(),
  });
  await rejectPendingOffers(ctx, request._id);
}
async function active(ctx: MutationCtx, id: Id<'wantedRequests'>) {
  const request = await ctx.db.get(id);
  if (!request || request.status !== 'active') throw new Error('Bu alım talebi artık açık değil.');
  if (request.expiresAt <= Date.now()) throw new Error('Alım talebinin süresi dolmuş.');
  return request;
}

export const create = mutation({
  // minYear/maxYear stay optional temporarily so older installed clients can
  // publish safely during the transition. New requests no longer store or use them.
  args: { brand: v.string(), model: v.string(), minYear: v.optional(v.number()),
    maxYear: v.optional(v.number()), maxMileage: v.optional(v.number()),
    price: v.number(), note: v.optional(v.string()), priceRangeVersion: v.optional(v.literal(1)) },
  returns: v.id('wantedRequests'),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    assertPlayerCanTrade(buyer);
    await checkRateLimit(ctx, buyer._id, 'wantedRequest', 3, 60_000);
    const brand = args.brand.trim(); const model = args.model.trim();
    if (!brand || !model || brand.length > 60 || model.length > 60) throw new Error('Marka ve model seç.');
    if (!Number.isSafeInteger(args.price)) throw new Error('Fiyat tam sayı olmalı.');
    assertAmount(args.price, 'Alım fiyatı');
    if (args.priceRangeVersion === 1) {
      const catalog = await ctx.db.query('vehicleCatalog')
        .withIndex('by_brand_and_model', q => q.eq('brand', brand).eq('model', model)).unique();
      if (!catalog) throw new Error('Seçilen marka ve model katalogda bulunamadı.');
      const range = wantedPriceRange(catalog.baseMarketValue);
      if (args.price < range.min || args.price > range.max) throw new Error(`Alım fiyatı piyasa değerinin %80–%120 aralığında olmalı (${range.min.toLocaleString('tr-TR')}–${range.max.toLocaleString('tr-TR')} ₺).`);
    }
    if (args.maxMileage !== undefined && (!Number.isInteger(args.maxMileage) || args.maxMileage < 0 || args.maxMileage > 5_000_000)) throw new Error('Kilometre sınırı geçersiz.');
    const activeRequests = await ctx.db.query('wantedRequests')
      .withIndex('by_buyer_status_expiresAt', q => q.eq('buyerId', buyer._id).eq('status', 'active').gt('expiresAt', Date.now()))
      .take(3);
    if (activeRequests.length >= 3) throw new Error('Aynı anda en fazla 3 alım talebi açabilirsin.');
    if (availableBalance(buyer) < args.price) throw new Error('Alım fiyatını bloke etmek için yeterli kullanılabilir bakiyen yok.');
    const now = Date.now();
    await patchPlayerWithMetrics(ctx, buyer, { balance: buyer.balance - args.price, blockedBalance: (buyer.blockedBalance ?? 0) + args.price });
    const requestId = await ctx.db.insert('wantedRequests', {
      buyerId: buyer._id, buyerName: buyer.gallery?.name ?? buyer.displayName,
      brand, model, maxMileage: args.maxMileage, price: args.price,
      note: args.note?.trim().slice(0, 200) || undefined,
      status: 'active', createdAt: now, expiresAt: now + 7 * DAY,
    });
    await ctx.scheduler.runAt(now + 7 * DAY, expireOneRef, { requestId });
    return requestId;
  },
});

export const browse = query({
  args: { paginationOpts: paginationOptsValidator, brand: v.optional(v.string()) },
  returns: paginationResultValidator(item),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    const brand = args.brand?.trim();
    if (brand && brand.length > 60) throw new Error('Marka filtresi geçersiz.');
    const now = Date.now();
    const paginationOpts = { ...args.paginationOpts,
      numItems: Math.min(100, args.paginationOpts.numItems * BROWSE_OVERSCAN_FACTOR) };
    const page = brand
      ? await ctx.db.query('wantedRequests').withIndex('by_status_brand_expiresAt', q => q.eq('status', 'active').eq('brand', brand).gt('expiresAt', now)).order('desc').paginate(paginationOpts)
      : await ctx.db.query('wantedRequests').withIndex('by_status_expiresAt', q => q.eq('status', 'active').gt('expiresAt', now)).order('desc').paginate(paginationOpts);
    const blocked = me ? await blockedPlayerIds(ctx, me._id, page.page.map(row => row.buyerId)) : new Set<string>();
    return { ...page, page: page.page.filter(row => !blocked.has(row.buyerId)).map(publicItem) };
  },
});

export const mine = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(item),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const page = await ctx.db.query('wantedRequests').withIndex('by_buyer_createdAt', q => q.eq('buyerId', me._id)).order('desc').paginate(args.paginationOpts);
    return { ...page, page: page.page.map(publicItem) };
  },
});

export const offersForMine = query({
  args: { requestId: v.id('wantedRequests') }, returns: v.array(offerItem),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!me || request?.buyerId !== me._id) return [];
    const offers = await ctx.db.query('wantedOffers').withIndex('by_request_status', q => q.eq('requestId', args.requestId).eq('status', 'pending')).take(30);
    return offers.map(publicOffer);
  },
});

export const close = mutation({
  args: { requestId: v.id('wantedRequests') }, returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlayer(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request || request.buyerId !== me._id) throw new Error('Talep sana ait değil.');
    await release(ctx, request, 'closed', 'user_cancelled');
    return null;
  },
});

async function sellerVehicle(ctx: MutationCtx, seller: Doc<'players'>, vehicleGameId: string, request: Doc<'wantedRequests'>) {
  assertPlayerCanTrade(seller);
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
  if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== seller._id || vehicle.deletionArchiveState !== undefined) throw new Error('Araç artık sana ait değil.');
  if (!matches(vehicle, request)) throw new Error('Araç alım talebinin şartlarına uymuyor.');
  const { availability } = await assertVehicleAvailable(ctx, vehicleGameId);
  if (availability.hasUnrepairedDamage || availability.partsOnly) throw new Error('Hasarlı araç bu talebe satılamaz.');
  return vehicle;
}
async function settle(ctx: MutationCtx, request: Doc<'wantedRequests'>, seller: Doc<'players'>, vehicleGameId: string, price: number) {
  const buyer = await ctx.db.get(request.buyerId);
  if (!buyer) throw new Error('Alıcı bulunamadı.');
  assertPlayerCanTrade(buyer);
  await assertPlayersCanInteract(ctx, buyer._id, seller._id);
  if (buyer._id === seller._id) throw new Error('Kendi aracını alamazsın.');
  const vehicle = await sellerVehicle(ctx, seller, vehicleGameId, request);
  if (!Number.isSafeInteger(price)) throw new Error('Satış fiyatı geçersiz.');
  assertAmount(price, 'Satış fiyatı');
  if (availableBalance(buyer) + request.price < price || (buyer.blockedBalance ?? 0) < request.price) throw new Error('Alıcının bakiyesi yetersiz.');
  // Convex mutation is atomic: held money becomes spendable only inside this
  // transaction, immediately before the shared sale settlement consumes it.
  await patchPlayerWithMetrics(ctx, buyer, { balance: buyer.balance + request.price, blockedBalance: (buyer.blockedBalance ?? 0) - request.price });
  await settleDirectSale(ctx, { buyer: { ...buyer, balance: buyer.balance + request.price, blockedBalance: (buyer.blockedBalance ?? 0) - request.price }, seller, vehicle, price, source: 'direct' });
  await ctx.db.patch(request._id, { status: 'fulfilled', vehicleGameId });
  await rejectPendingOffers(ctx, request._id);
}

export const sellNow = mutation({
  args: { requestId: v.id('wantedRequests'), vehicleGameId: v.string() }, returns: v.null(),
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    const request = await active(ctx, args.requestId);
    await checkRateLimit(ctx, seller._id, 'wantedSell', 5, 60_000);
    await settle(ctx, request, seller, args.vehicleGameId, request.price);
    return null;
  },
});

export const propose = mutation({
  args: { requestId: v.id('wantedRequests'), vehicleGameId: v.string(), price: v.number() }, returns: v.id('wantedOffers'),
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    const request = await active(ctx, args.requestId);
    if (seller._id === request.buyerId) throw new Error('Kendi talebine teklif veremezsin.');
    if (!Number.isSafeInteger(args.price)) throw new Error('Teklif fiyatı tam sayı olmalı.');
    assertAmount(args.price, 'Teklif');
    await checkRateLimit(ctx, seller._id, 'wantedOffer', 5, 60_000);
    const vehicle = await sellerVehicle(ctx, seller, args.vehicleGameId, request);
    await assertPlayersCanInteract(ctx, seller._id, request.buyerId);
    const existing = await ctx.db.query('wantedOffers').withIndex('by_request_status', q => q.eq('requestId', request._id).eq('status', 'pending')).take(30);
    if (existing.length >= 30) throw new Error('Bu talep şimdilik daha fazla pazarlık teklifi alamıyor.');
    if (existing.some(row => row.sellerId === seller._id && row.vehicleGameId === args.vehicleGameId)) throw new Error('Bu araç için açık teklifin var.');
    const offerId = await ctx.db.insert('wantedOffers', { requestId: request._id, sellerId: seller._id, sellerName: seller.gallery?.name ?? seller.displayName, vehicleGameId: args.vehicleGameId, vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`, price: args.price, status: 'pending', createdAt: Date.now() });
    await notify(ctx, { playerId: request.buyerId, vehicleGameId: args.vehicleGameId,
      type: 'wanted_offer', title: 'Aradığın araca teklif geldi',
      message: `${request.brand} ${request.model} için ${seller.gallery?.name ?? seller.displayName} ${args.price.toLocaleString('tr-TR')} ₺ istedi.`,
      data: { url: '/wanted' } });
    return offerId;
  },
});

export const respond = mutation({
  args: { offerId: v.id('wantedOffers'), accept: v.boolean() }, returns: v.null(),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.status !== 'pending') throw new Error('Teklif artık açık değil.');
    const request = await active(ctx, offer.requestId);
    if (request.buyerId !== buyer._id) throw new Error('Bu teklif sana ait değil.');
    if (!args.accept) { await ctx.db.patch(offer._id, { status: 'rejected' }); return null; }
    const seller = await ctx.db.get(offer.sellerId);
    if (!seller) throw new Error('Satıcı bulunamadı.');
    await settle(ctx, request, seller, offer.vehicleGameId, offer.price);
    await ctx.db.patch(offer._id, { status: 'accepted' });
    return null;
  },
});

export const expireDue = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('wantedRequests').withIndex('by_status_expiresAt', q => q.eq('status', 'active').lte('expiresAt', Date.now())).paginate({ cursor: args.cursor ?? null, numItems: 25 });
    for (const request of page.page) await release(ctx, request, 'closed', 'expired');
    if (!page.isDone) await ctx.scheduler.runAfter(0, expireRef, { cursor: page.continueCursor });
    return { processed: page.page.length, isDone: page.isDone };
  },
});

export const expireOne = internalMutation({
  args: { requestId: v.id('wantedRequests') }, returns: v.null(),
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (request?.status === 'active' && request.expiresAt <= Date.now()) await release(ctx, request, 'closed', 'expired');
    return null;
  },
});
