import { internalMutation, mutation } from './functions';
import { galleryCapacities } from '../shared/galleryUpgrades';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import { MutationCtx } from './_generated/server';
import { requirePlayer, currentPlayer } from './lib/players';
import { settleDirectSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { maxCommissionRate } from './lib/gallery';
import { ensureVehicleCondition } from './lib/inspection';
import { buyRequestExpiry, vehicleMatchesRequest } from './buyRequests';
import { assertVehicleAvailable, setVehicleGalleryAvailability, setVehicleListingAvailability } from './lib/vehicleAvailability';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { patchPlayerWithMetrics, recordGalleryDealOutcome } from './lib/metrics';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { insertNotification } from './lib/commonCounters';
import { galleryListingFields } from './lib/galleryDenorm';
import { buildListingSearchTokens } from '../shared/search';
import { incrementMarketCount } from './lib/aggregations';
import { adjustActiveListingCount, listingSellerCounts } from './lib/listingSellerStats';
import { adjustSellerBrandStats } from './lib/listingSellerBrands';
import { notify } from './lib/notify';
import { galleryDealCancellationFee } from './lib/galleryDealCancellation';

const uuid = () => crypto.randomUUID();
const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const GALLERY_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const LEGACY_EXPIRY_PAGE_SIZE = 10;
const LEGACY_BACKFILL_STALE_MS = 5 * 60 * 1000;

function effectiveExpiry(deal: Doc<'galleryDeals'>) {
  return deal.expiresAt ?? (deal.initiatedBy === 'seller' && deal.mode === 'consignment'
    ? deal.createdAt + GALLERY_INVITE_TTL_MS
    : undefined);
}

async function expireDeal(ctx: MutationCtx, deal: Doc<'galleryDeals'>, now: number) {
  await ctx.db.patch(deal._id, {
    status: 'expired', updatedAt: now,
    events: [...deal.events, { id: `ev-${uuid()}`, type: 'expired', actorName: 'Sistem', createdAt: now }],
  });
  if (deal.initiatedBy === 'seller') {
    await setVehicleGalleryAvailability(ctx, deal.vehicleGameId);
    if (deal.mode === 'consignment') {
      await notify(ctx, {
        playerId: deal.sellerId, vehicleGameId: deal.vehicleGameId, type: 'gallery_deal',
        title: 'Konsinye teklifinin süresi doldu',
        message: `${deal.galleryName} 24 saat içinde yanıt vermedi. Aracın serbest; ücret kesilmedi. Teklifi yeniden gönderebilirsin.`,
        data: { url: `/gallery/deal/${deal._id}` }, now,
      });
    }
  }
  await recordGalleryDealOutcome(ctx, deal.galleryOwnerId, 'expired');
}

const clientDealValidator = v.object({
  id: v.id('galleryDeals'),
  vehicleGameId: v.string(),
  galleryOwnerId: v.id('players'),
  galleryName: v.string(),
  sellerId: v.id('players'),
  sellerName: v.string(),
  mode: v.union(v.literal('outright'), v.literal('consignment')),
  initiatedBy: v.union(v.literal('seller'), v.literal('gallery')),
  buyRequestId: v.optional(v.id('buyRequests')),
  price: v.number(),
  commissionRate: v.optional(v.number()),
  counterPrice: v.optional(v.number()),
  counterCommissionRate: v.optional(v.number()),
  cancellationFee: v.number(),
  cancellationFeePaid: v.optional(v.number()),
  expiresAt: v.optional(v.number()),
  status: v.union(
    v.literal('pending'),
    v.literal('countered'),
    v.literal('accepted'),
    v.literal('rejected'),
    v.literal('cancelled'),
    v.literal('expired'),
  ),
  events: v.array(v.object({
    id: v.string(),
    type: v.string(),
    actorName: v.string(),
    price: v.optional(v.number()),
    commissionRate: v.optional(v.number()),
    createdAt: v.string(),
  })),
  createdAt: v.string(),
  updatedAt: v.string(),
});

function cancellationFeeFor(deal: Doc<'galleryDeals'>): number {
  // Galerinin henüz kabul edilmemiş karşı teklifi, sahibin ödeyeceği bedeli
  // değiştiremez. Ücret yalnızca sahibin gönderirken onayladığı ilk şartlara göre hesaplanır.
  return galleryDealCancellationFee(deal);
}

function clientStatus(deal: Doc<'galleryDeals'>) {
  return deal.status;
}

function isOpenDeal(deal: Doc<'galleryDeals'>) {
  const status = clientStatus(deal);
  return status === 'pending' || status === 'countered';
}

function toClient(deal: Doc<'galleryDeals'>) {
  return {
    id: deal._id,
    vehicleGameId: deal.vehicleGameId,
    galleryOwnerId: deal.galleryOwnerId,
    galleryName: deal.galleryName,
    sellerId: deal.sellerId,
    sellerName: deal.sellerName,
    mode: deal.mode,
    initiatedBy: deal.initiatedBy,
    buyRequestId: deal.buyRequestId,
    price: deal.price,
    commissionRate: deal.commissionRate,
    counterPrice: deal.counterPrice,
    counterCommissionRate: deal.counterCommissionRate,
    cancellationFee: cancellationFeeFor(deal),
    cancellationFeePaid: deal.cancellationFeePaid,
    expiresAt: effectiveExpiry(deal),
    status: clientStatus(deal),
    events: deal.events.map((e) => ({ ...e, createdAt: iso(e.createdAt) })),
    createdAt: iso(deal.createdAt),
    updatedAt: iso(deal.updatedAt),
  };
}

// --- Sorgular ---------------------------------------------------------------

// Galerinin (bana) gelen anlaşma teklifleri.
export const incomingPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientDealValidator),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('galleryDeals').withIndex('by_gallery_updatedAt', (q) => q.eq('galleryOwnerId', me._id)).order('desc').paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, me._id, result.page.map((deal) => deal.sellerId));
    return {
      ...result,
      // Engellenmiş kullanıcıların geçmiş kayıtlarını gizlemeye devam et; ancak
      // açık anlaşmayı görünür tut ki taraflar güvenli biçimde ret/iptal yapabilsin.
      page: result.page.filter((deal) => isOpenDeal(deal) || !blockedIds.has(deal.sellerId)).map(toClient),
    };
  },
});

export const expireInvite = internalMutation({
  args: { dealId: v.id('galleryDeals') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const deal = await ctx.db.get(args.dealId);
    if (!deal || deal.expiresAt === undefined) return null;
    if (deal.status !== 'pending' && deal.status !== 'countered') return null;
    const now = Date.now();
    if (now < deal.expiresAt) {
      await ctx.scheduler.runAt(deal.expiresAt, internal.galleryDeals.expireInvite, { dealId: deal._id });
      return null;
    }
    await expireDeal(ctx, deal, now);
    return null;
  },
});

// Eski konsinye tekliflerini 24 saat kuralına taşır. Cursor ve kurtarma saati,
// deploy sırasında kesilen taramanın kaldığı yerden devam etmesini sağlar.
export const ensureLegacyExpiryBackfill = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const state = await ctx.db.query('galleryDealExpiryBackfill')
      .withIndex('by_key', q => q.eq('key', 'v1')).unique();
    if (state?.status === 'completed') return null;
    if (!state) {
      await ctx.db.insert('galleryDealExpiryBackfill', {
        key: 'v1', status: 'running', processed: 0, updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.galleryDeals.processLegacyExpiryBackfill, {});
    } else if (now - state.updatedAt >= LEGACY_BACKFILL_STALE_MS) {
      await ctx.db.patch(state._id, { updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.galleryDeals.processLegacyExpiryBackfill, {});
    }
    return null;
  },
});

export const processLegacyExpiryBackfill = internalMutation({
  args: {},
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx) => {
    const state = await ctx.db.query('galleryDealExpiryBackfill')
      .withIndex('by_key', q => q.eq('key', 'v1')).unique();
    if (!state || state.status === 'completed') return { processed: 0, completed: true };
    const page = await ctx.db.query('galleryDeals').paginate({
      cursor: state.cursor ?? null, numItems: LEGACY_EXPIRY_PAGE_SIZE,
    });
    const now = Date.now();
    for (const deal of page.page) {
      if (deal.initiatedBy !== 'seller' || deal.mode !== 'consignment'
        || deal.expiresAt !== undefined || (deal.status !== 'pending' && deal.status !== 'countered')) continue;
      const expiresAt = deal.createdAt + GALLERY_INVITE_TTL_MS;
      if (expiresAt <= now) {
        await expireDeal(ctx, deal, now);
      } else {
        await ctx.db.patch(deal._id, { expiresAt });
        await ctx.scheduler.runAt(expiresAt, internal.galleryDeals.expireInvite, { dealId: deal._id });
      }
    }
    const processed = state.processed + page.page.length;
    if (page.isDone) {
      await ctx.db.patch(state._id, {
        status: 'completed', cursor: undefined, processed, updatedAt: now, completedAt: now,
      });
    } else {
      await ctx.db.patch(state._id, { cursor: page.continueCursor, processed, updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.galleryDeals.processLegacyExpiryBackfill, {});
    }
    return { processed: page.page.length, completed: page.isDone };
  },
});

// Benim (satıcı olarak) galerilere gönderdiğim anlaşmalar.
export const minePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientDealValidator),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('galleryDeals').withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', me._id)).order('desc').paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, me._id, result.page.map((deal) => deal.galleryOwnerId));
    return {
      ...result,
      page: result.page.filter((deal) => isOpenDeal(deal) || !blockedIds.has(deal.galleryOwnerId)).map(toClient),
    };
  },
});

// Bildirim ve takip kartları tek bir anlaşmayı doğrudan açar. Yalnızca iki
// katılımcı kaydı okuyabilir; anlaşma kimliğini bilen üçüncü kişiye veri sızmaz.
export const byId = query({
  args: { dealId: v.id('galleryDeals') },
  returns: v.union(clientDealValidator, v.null()),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return null;
    const deal = await ctx.db.get(args.dealId);
    if (!deal) return null;
    if (deal.galleryOwnerId !== me._id && deal.sellerId !== me._id) return null;
    return toClient(deal);
  },
});

// --- Oluşturma --------------------------------------------------------------

// Oyuncu, sahip olduğu bir aracı bir galeriye satmak/konsinye vermek için teklif eder.
export const requestToGallery = mutation({
  args: {
    vehicleGameId: v.string(),
    galleryOwnerId: v.id('players'),
    mode: v.union(v.literal('outright'), v.literal('consignment')),
    price: v.number(),
    commissionRate: v.optional(v.number()),
    buyRequestId: v.optional(v.id('buyRequests')),
  },
  returns: v.id('galleryDeals'),
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    await checkRateLimit(ctx, seller._id, 'galleryDeal', 20, 60_000);
    assertAmount(args.price, args.mode === 'outright' ? 'Satış fiyatı' : 'Liste fiyatı');

    if (args.galleryOwnerId === seller._id) throw new Error('Kendi galerinize teklif gönderemezsiniz.');
    await assertPlayersCanInteract(ctx, seller._id, args.galleryOwnerId);
    const gallery = await ctx.db.get(args.galleryOwnerId);
    if (!gallery || !gallery.gallery) throw new Error('Hedef galeri bulunamadı.');

    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId)).first();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    if (vehicle.ownerId !== seller._id) throw new Error('Yalnızca sahibi olduğunuz aracı teklif edebilirsiniz.');
    await assertVehicleAvailable(ctx, args.vehicleGameId);

    // Bir alım talebine yanıtsa: talep aktif olmalı, araç kriterlere uymalı, fiyat bütçeyi aşmamalı.
    if (args.buyRequestId) {
      const request = await ctx.db.get(args.buyRequestId);
      if (!request || request.status !== 'active' || buyRequestExpiry(request) <= Date.now()) throw new Error('Alım talebi artık aktif değil.');
      if (request.galleryOwnerId !== args.galleryOwnerId) throw new Error('Alım talebi bu galeriye ait değil.');
      if (args.mode !== 'outright') throw new Error('Alım taleplerine yalnızca doğrudan satış teklifi verilebilir.');
      if (!vehicleMatchesRequest(vehicle, request)) throw new Error('Aracınız bu talebin kriterlerine uymuyor.');
      if (args.price > request.maxPrice) throw new Error('Teklifiniz galerinin bütçesini aşıyor.');
    }

    let commissionRate: number | undefined;
    if (args.mode === 'consignment') {
      const cap = maxCommissionRate(gallery);
      commissionRate = args.commissionRate ?? cap;
      if (commissionRate <= 0 || commissionRate > cap) throw new Error(`Komisyon %0 ile %${Math.round(cap * 100)} arasında olmalıdır.`);
    }

    const now = Date.now();
    const expiresAt = args.mode === 'consignment' ? now + GALLERY_INVITE_TTL_MS : undefined;
    const id = await ctx.db.insert('galleryDeals', {
      vehicleGameId: args.vehicleGameId,
      galleryOwnerId: args.galleryOwnerId,
      galleryName: gallery.gallery.name,
      sellerId: seller._id,
      sellerName: seller.displayName,
      mode: args.mode,
      initiatedBy: 'seller',
      buyRequestId: args.buyRequestId,
      price: args.price,
      commissionRate,
      status: 'pending',
      expiresAt,
      events: [{ id: `ev-${uuid()}`, type: 'offer', actorName: seller.displayName, price: args.price, commissionRate, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    const inserted = await ctx.db.get(id);
    if (inserted) await setVehicleGalleryAvailability(ctx, vehicle.gameId, inserted);
    if (expiresAt !== undefined) await ctx.scheduler.runAt(expiresAt, internal.galleryDeals.expireInvite, { dealId: id });
    await notify(ctx, {
      playerId: gallery._id, vehicleGameId: args.vehicleGameId, type: 'gallery_deal',
      title: args.mode === 'outright' ? 'Galerinize araç satış teklifi' : 'Yeni konsinye araç isteği',
      message: args.mode === 'consignment'
        ? `${seller.displayName}, ${vehicle.brand} ${vehicle.model} aracını galerine konsinye vermek istiyor. 24 saat içinde yanıtla.`
        : `${seller.displayName}, ${vehicle.brand} ${vehicle.model} için ${fmt(args.price)} ₺ teklif etti.`,
      data: { url: `/gallery/deal/${id}` },
      now,
    });
    return id;
  },
});

// Süresi dolmuş konsinye teklifini yalnızca araç sahibi, aynı şartlarla yeniden açabilir.
export const resendExpiredConsignment = mutation({
  args: { dealId: v.id('galleryDeals') },
  returns: v.id('galleryDeals'),
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    await checkRateLimit(ctx, seller._id, 'galleryDeal', 20, 60_000);
    const old = await ctx.db.get(args.dealId);
    if (!old || old.sellerId !== seller._id || old.initiatedBy !== 'seller' || old.mode !== 'consignment') {
      throw new Error('Yeniden gönderilebilecek konsinye teklifin bulunamadı.');
    }
    const now = Date.now();
    if (old.status !== 'expired' && !((old.status === 'pending' || old.status === 'countered') && (effectiveExpiry(old) ?? Infinity) <= now)) {
      throw new Error('Bu teklifin süresi henüz dolmadı.');
    }
    if (old.status !== 'expired') await expireDeal(ctx, old, now);
    const gallery = await ctx.db.get(old.galleryOwnerId);
    if (!gallery?.gallery) throw new Error('Galeri artık mevcut değil.');
    await assertPlayersCanInteract(ctx, seller._id, gallery._id);
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', old.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerId !== seller._id) throw new Error('Araç artık sana ait değil.');
    await assertVehicleAvailable(ctx, old.vehicleGameId);
    const cap = maxCommissionRate(gallery);
    if (!old.commissionRate || old.commissionRate > cap) throw new Error('Galerinin komisyon koşulları değişti; yeni teklif oluştur.');
    const expiresAt = now + GALLERY_INVITE_TTL_MS;
    const id = await ctx.db.insert('galleryDeals', {
      vehicleGameId: old.vehicleGameId,
      galleryOwnerId: gallery._id, galleryName: gallery.gallery.name,
      sellerId: seller._id, sellerName: seller.displayName,
      mode: 'consignment', initiatedBy: 'seller',
      price: old.price, commissionRate: old.commissionRate,
      status: 'pending', expiresAt,
      events: [{ id: `ev-${uuid()}`, type: 'offer', actorName: seller.displayName, price: old.price, commissionRate: old.commissionRate, createdAt: now }],
      createdAt: now, updatedAt: now,
    });
    const deal = await ctx.db.get(id);
    if (deal) await setVehicleGalleryAvailability(ctx, vehicle.gameId, deal);
    await ctx.scheduler.runAt(expiresAt, internal.galleryDeals.expireInvite, { dealId: id });
    await notify(ctx, {
      playerId: gallery._id, vehicleGameId: vehicle.gameId, type: 'gallery_deal',
      title: 'Konsinye araç isteği yeniden gönderildi',
      message: `${seller.displayName}, ${vehicle.brand} ${vehicle.model} aracını galerine yeniden teklif etti. 24 saat içinde yanıtla.`,
      data: { url: `/gallery/deal/${id}` }, now,
    });
    return id;
  },
});

// Galeri, alım talebine uyan dış envanter sahibine tek tıkla doğrudan alım teklifi gönderir.
export const inviteVehicle = mutation({
  args: { vehicleGameId: v.string(), price: v.number(), buyRequestId: v.optional(v.id('buyRequests')) },
  returns: v.id('galleryDeals'),
  handler: async (ctx, args) => {
    const gallery = await requirePlayer(ctx);
    if (!gallery.gallery) throw new Error('Bu işlem yalnızca galerilere açıktır.');
    await checkRateLimit(ctx, gallery._id, 'galleryInvite', 15, 60_000);
    assertAmount(args.price, 'Alım teklifi');
    if (availableBalance(gallery) < args.price) throw new Error('Galerinin kullanılabilir bakiyesi bu teklif için yetersiz.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId)).first();
    if (!vehicle || vehicle.ownerType !== 'player') throw new Error('Teklif verilebilir oyuncu aracı bulunamadı.');
    if (vehicle.ownerId === gallery._id) throw new Error('Kendi aracınıza alım teklifi gönderemezsiniz.');
    await assertVehicleAvailable(ctx, vehicle.gameId);
    const seller = await ctx.db.get(vehicle.ownerId as Id<'players'>);
    if (!seller) throw new Error('Araç sahibi bulunamadı.');
    await assertPlayersCanInteract(ctx, gallery._id, seller._id);
    if (args.buyRequestId) {
      const request = await ctx.db.get(args.buyRequestId);
      if (!request || request.galleryOwnerId !== gallery._id || request.status !== 'active' || buyRequestExpiry(request) <= Date.now()) throw new Error('Alım talebi aktif değil.');
      if (!vehicleMatchesRequest(vehicle, request) || args.price > request.maxPrice) throw new Error('Araç veya teklif tutarı alım talebiyle eşleşmiyor.');
    }
    const now = Date.now();
    const expiresAt = now + GALLERY_INVITE_TTL_MS;
    const id = await ctx.db.insert('galleryDeals', {
      vehicleGameId: vehicle.gameId,
      galleryOwnerId: gallery._id,
      galleryName: gallery.gallery.name,
      sellerId: seller._id,
      sellerName: seller.displayName,
      mode: 'outright',
      initiatedBy: 'gallery',
      buyRequestId: args.buyRequestId,
      price: args.price,
      counterPrice: args.price,
      status: 'countered',
      expiresAt,
      events: [{ id: `ev-${uuid()}`, type: 'counter', actorName: gallery.displayName, price: args.price, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.scheduler.runAt(expiresAt, internal.galleryDeals.expireInvite, { dealId: id });
    await notify(ctx, {
      playerId: seller._id,
      vehicleGameId: vehicle.gameId,
      type: 'gallery_deal',
      title: `${gallery.gallery.name} aracınıza talip`,
      message: `${vehicle.brand} ${vehicle.model} için ${fmt(args.price)} ₺ doğrudan alım teklifi aldınız.`,
      data: { url: `/gallery/deal/${id}` },
      now,
    });
    return id;
  },
});

// --- Yanıt (kabul/karşı teklif/ret/iptal) -----------------------------------

export const respond = mutation({
  args: {
    dealId: v.id('galleryDeals'),
    action: v.union(v.literal('accept'), v.literal('reject'), v.literal('counter'), v.literal('cancel')),
    counterPrice: v.optional(v.number()),
    counterCommissionRate: v.optional(v.number()),
  },
  returns: v.union(v.null(), v.literal('expired')),
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const deal = await ctx.db.get(args.dealId);
    if (!deal) throw new Error('Anlaşma bulunamadı.');
    if (deal.status !== 'pending' && deal.status !== 'countered') throw new Error('Bu anlaşma artık işlem kabul etmiyor.');
    const isGallery = actor._id === deal.galleryOwnerId;
    const isSeller = actor._id === deal.sellerId;
    if (!isGallery && !isSeller) throw new Error('Bu anlaşma için yetkiniz yok.');
    const now = Date.now();
    if ((effectiveExpiry(deal) ?? Infinity) <= now) {
      await expireDeal(ctx, deal, now);
      return 'expired' as const;
    }
    const addEvent = (type: string, price?: number, commissionRate?: number) => [
      ...deal.events,
      { id: `ev-${uuid()}`, type, actorName: actor.displayName, price, commissionRate, createdAt: now },
    ];

    const cancelDeal = async () => {
      if (deal.cancellationFeePaidAt !== undefined) throw new Error('Bu anlaşmanın iptal işlemi daha önce tamamlandı.');
      const quotedFee = cancellationFeeFor(deal);
      if (quotedFee > availableBalance(actor)) {
        throw new Error(`İptal için ${fmt(quotedFee)} ₺ komisyonun tamamı kullanılabilir bakiyende olmalı.`);
      }
      const fee = quotedFee;

      if (fee > 0) {
        if (!isSeller) throw new Error('İptal komisyonu yalnızca araç sahibinin iptalinde uygulanır.');
        const gallery = await ctx.db.get(deal.galleryOwnerId);
        if (!gallery || !gallery.gallery) throw new Error('Galeri bulunamadı. İptal işlemi gerçekleştirilemedi.');
        await patchPlayerWithMetrics(ctx, actor, { balance: actor.balance - fee });
        await patchPlayerWithMetrics(ctx, gallery, { balance: gallery.balance + fee });
      }

      await ctx.db.patch(deal._id, {
        status: 'cancelled',
        cancellationFeePaid: fee,
        cancellationFeePaidAt: now,
        updatedAt: now,
        events: addEvent('cancelled'),
      });
      await setVehicleGalleryAvailability(ctx, deal.vehicleGameId);
      await recordGalleryDealOutcome(ctx, deal.galleryOwnerId, 'cancelled');
    };

    if (args.action === 'cancel') {
      const isInitiator = deal.initiatedBy === 'seller' ? isSeller : isGallery;
      if (!isInitiator) throw new Error('Teklifi yalnızca gönderen iptal edebilir.');
      await cancelDeal();
      return null;
    }

    if (args.action === 'reject') {
      // pending: galeri reddeder. countered: satıcı reddeder.
      if (deal.status === 'pending' && !isGallery) throw new Error('Bekleyen teklifi yalnızca galeri reddedebilir.');
      if (deal.status === 'countered' && !isSeller) throw new Error('Karşı teklifi yalnızca satıcı reddedebilir.');
      // Kabul edilmemiş karşı teklif reddedildiğinde hiçbir ücret doğmaz.
      await ctx.db.patch(deal._id, { status: 'rejected', updatedAt: now, events: addEvent('rejected') });
      await setVehicleGalleryAvailability(ctx, deal.vehicleGameId);
      await recordGalleryDealOutcome(ctx, deal.galleryOwnerId, 'rejected');
      if (isGallery && deal.initiatedBy === 'seller') {
        await notify(ctx, {
          playerId: deal.sellerId, vehicleGameId: deal.vehicleGameId, type: 'gallery_deal',
          title: 'Galeri teklifini reddetti',
          message: `${deal.galleryName} araç teklifini kabul etmedi. Aracın serbest bırakıldı; ücret kesilmedi.`,
          data: { url: `/gallery/deal/${deal._id}` }, now,
        });
      }
      return null;
    }

    // Engelleme, tarafların açık bir teklifi reddetmesini veya geri çekmesini
    // önleyemez. Yeni şart sunma ve kabul etme ise etkileşim izni gerektirir.
    await assertPlayersCanInteract(ctx, deal.galleryOwnerId, deal.sellerId);

    if (args.action === 'counter') {
      if (!isGallery || deal.status !== 'pending') throw new Error('Yalnızca galeri, bekleyen teklife karşı teklif verebilir.');
      assertAmount(args.counterPrice ?? 0, deal.mode === 'outright' ? 'Karşı fiyat' : 'Liste fiyatı');
      let counterCommissionRate: number | undefined;
      if (deal.mode === 'consignment') {
        const cap = maxCommissionRate(actor);
        counterCommissionRate = args.counterCommissionRate ?? deal.commissionRate ?? cap;
        if (counterCommissionRate <= 0 || counterCommissionRate > cap) throw new Error(`Komisyon %0 ile %${Math.round(cap * 100)} arasında olmalıdır.`);
      }
      await ctx.db.patch(deal._id, {
        status: 'countered', counterPrice: args.counterPrice, counterCommissionRate, updatedAt: now,
        events: addEvent('counter', args.counterPrice, counterCommissionRate),
      });
      const updated = await ctx.db.get(deal._id);
      if (updated) await setVehicleGalleryAvailability(ctx, deal.vehicleGameId, updated);
      await notify(ctx, {
        playerId: deal.sellerId, vehicleGameId: deal.vehicleGameId, type: 'gallery_deal',
        title: 'Galeri karşı teklif verdi',
        message: `${deal.galleryName}, ${fmt(args.counterPrice ?? 0)} ₺ karşı teklif verdi.`,
        data: { url: `/gallery/deal/${deal._id}` },
        now,
      });
      return null;
    }

    // accept
    if (deal.status === 'pending' && !isGallery) throw new Error('Bekleyen teklifi yalnızca galeri kabul edebilir.');
    if (deal.status === 'countered' && !isSeller) throw new Error('Karşı teklifi yalnızca satıcı kabul edebilir.');
    const finalPrice = deal.status === 'countered' ? deal.counterPrice! : deal.price;
    const finalCommissionRate = deal.status === 'countered' ? deal.counterCommissionRate : deal.commissionRate;

    await executeDeal(ctx, deal, finalPrice, finalCommissionRate, now);
    await ctx.db.patch(deal._id, { status: 'accepted', updatedAt: now, events: addEvent('accepted', finalPrice, finalCommissionRate) });
    await setVehicleGalleryAvailability(ctx, deal.vehicleGameId);
    await recordGalleryDealOutcome(ctx, deal.galleryOwnerId, 'accepted');
    return null;
  },
});

// Anlaşmayı gerçekleştirir: outright → doğrudan satış; consignment → konsinye ilan.
async function executeDeal(ctx: MutationCtx, deal: Doc<'galleryDeals'>, finalPrice: number, finalCommissionRate: number | undefined, now: number) {
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', deal.vehicleGameId)).first();
  if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
  if (vehicle.ownerId !== deal.sellerId) throw new Error('Araç artık satıcıya ait değil; anlaşma geçersiz.');
  await assertVehicleAvailable(ctx, deal.vehicleGameId, { ignoreGalleryDealId: deal._id });
  const gallery = await ctx.db.get(deal.galleryOwnerId);
  if (!gallery || !gallery.gallery) throw new Error('Galeri bulunamadı.');

  // Galeri ekspertizsiz almaz: raporu iliştir (gizli durum kaydı oluştur/al).
  await ensureVehicleCondition(ctx, vehicle);

  if (deal.mode === 'outright') {
    if (availableBalance(gallery) < finalPrice) throw new Error('Galerinin kullanılabilir bakiyesi bu alım için yetersiz.');
    const seller = await ctx.db.get(deal.sellerId);
    await settleDirectSale(ctx, { buyer: gallery, seller, vehicle, price: finalPrice, source: 'direct' });
    return;
  }

  // Faz 3: tier tabanı + parayla alınan ek slotlar = aktif konsinye limiti.
  const consignmentLimit = galleryCapacities(gallery).consignment;
  const storedCounts = await listingSellerCounts(ctx, gallery._id);
  const activeConsignments = storedCounts
    ? storedCounts.activeConsignmentCount
    : (await ctx.db
        .query('listings')
        .withIndex('by_seller_status', (q) => q.eq('sellerId', gallery._id).eq('status', 'active'))
        .take(consignmentLimit + 1))
      .filter((listing) => Boolean(listing.consignedById)).length;
  if (activeConsignments >= consignmentLimit) throw new Error(`Aktif konsinye limitin dolu (${activeConsignments}/${consignmentLimit}). Galeri Kontrol Merkezi'nden konsinye kapasiteni artır.`);

  // consignment: galeri adına aktif ilan oluştur (araç asıl sahipte kalır).
  const gameId = `consign-${uuid()}`;
  const listingId = await ctx.db.insert('listings', {
    gameId,
    vehicleGameId: vehicle.gameId,
    brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim, year: vehicle.year, mileage: vehicle.mileage,
    price: finalPrice,
    location: gallery.city,
    sellerType: 'player',
    sellerId: gallery._id,
    sellerName: gallery.displayName,
    sellerRating: gallery.reputationRating,
    status: 'active',
    featured: false,
    fuel: vehicle.fuel, transmission: vehicle.transmission, color: vehicle.color,
    category: vehicle.category, categoryLabel: vehicle.categoryLabel, bodyType: vehicle.bodyType, usageLabel: vehicle.usageLabel,
    description: vehicle.description, rarity: vehicle.rarity, specialName: vehicle.specialName, serialNumber: vehicle.serialNumber,
    mediaCount: vehicle.mediaCount, specifications: vehicle.specifications,
    consignedById: deal.sellerId,
    listedByGalleryId: gallery._id,
    consignmentMinimumSalePrice: finalPrice,
    sellerStatsCounted: true,
    sellerBrandStatsCounted: true,
    // Konsinye ilan galerinin markasıyla listelenir; bilgi ilana denormalize edilir.
    ...galleryListingFields(gallery),
    commissionRate: finalCommissionRate,
    inspectionShared: false,
    postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
    publishedAt: now,
    searchTokens: buildListingSearchTokens([
      gameId, vehicle.gameId, vehicle.brand, vehicle.model, vehicle.trim, vehicle.year,
      vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
      vehicle.categoryLabel, vehicle.bodyType, gallery.city, gallery.gallery.name,
      vehicle.specialName, vehicle.serialNumber,
    ]),
  });
  const insertedListing = await ctx.db.get(listingId);
  if (insertedListing) {
    await adjustActiveListingCount(ctx, insertedListing, 1);
    await adjustSellerBrandStats(ctx, insertedListing, 1);
  }
  await setVehicleListingAvailability(ctx, vehicle.gameId, gameId);
  await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category);
  await insertNotification(ctx, {
    playerId: deal.sellerId, vehicleGameId: vehicle.gameId, listingGameId: gameId, type: 'gallery_deal',
    title: 'Aracınız galeride listelendi',
    message: `${gallery.gallery.name}, ${vehicle.brand} ${vehicle.model} aracınızı ${fmt(finalPrice)} ₺'ye konsinye listeledi.`,
    read: false, createdAt: now,
  });
  await notifyGalleryFollowers(ctx, gallery._id, {
    listingGameId: gameId,
    vehicleGameId: vehicle.gameId,
    title: `${gallery.gallery.name} yeni konsinye araç ekledi`,
    message: `${vehicle.brand} ${vehicle.model} ${fmt(finalPrice)} ₺ fiyatla galeri vitrininde.`,
  });
}
