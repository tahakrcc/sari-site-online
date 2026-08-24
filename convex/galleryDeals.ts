import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { mutation, query } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { MutationCtx } from './_generated/server';
import { requirePlayer, currentPlayer } from './lib/players';
import { settleDirectSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { maxCommissionRate, inventorySlots, activeConsignmentLimit } from './lib/gallery';
import { ensureVehicleCondition } from './lib/inspection';
import { buyRequestExpiry, vehicleMatchesRequest } from './buyRequests';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { galleryListingFields } from './lib/galleryDenorm';

const uuid = () => crypto.randomUUID();
const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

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
    status: deal.status,
    events: deal.events.map((e) => ({ ...e, createdAt: iso(e.createdAt) })),
    createdAt: iso(deal.createdAt),
    updatedAt: iso(deal.updatedAt),
  };
}

// --- Sorgular ---------------------------------------------------------------

// Galerinin (bana) gelen anlaşma teklifleri.
export const incomingPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('galleryDeals').withIndex('by_gallery_updatedAt', (q) => q.eq('galleryOwnerId', me._id)).order('desc').paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, me._id);
    return { ...result, page: result.page.filter((deal) => !blockedIds.has(deal.sellerId)).map(toClient) };
  },
});

// Benim (satıcı olarak) galerilere gönderdiğim anlaşmalar.
export const minePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('galleryDeals').withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', me._id)).order('desc').paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, me._id);
    return { ...result, page: result.page.filter((deal) => !blockedIds.has(deal.galleryOwnerId)).map(toClient) };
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
      const cap = maxCommissionRate(gallery.level);
      commissionRate = args.commissionRate ?? cap;
      if (commissionRate <= 0 || commissionRate > cap) throw new Error(`Komisyon %0 ile %${Math.round(cap * 100)} arasında olmalıdır.`);
    }

    const now = Date.now();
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
      events: [{ id: `ev-${uuid()}`, type: 'offer', actorName: seller.displayName, price: args.price, commissionRate, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('notifications', {
      playerId: gallery._id, vehicleGameId: args.vehicleGameId, type: 'gallery_deal',
      title: args.mode === 'outright' ? 'Galerinize araç satış teklifi' : 'Galerinize konsinye teklifi',
      message: `${seller.displayName}, ${vehicle.brand} ${vehicle.model} için ${fmt(args.price)} ₺ teklif etti.`,
      read: false, createdAt: now,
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
      events: [{ id: `ev-${uuid()}`, type: 'counter', actorName: gallery.displayName, price: args.price, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('notifications', {
      playerId: seller._id,
      vehicleGameId: vehicle.gameId,
      type: 'gallery_deal',
      title: `${gallery.gallery.name} aracınıza talip`,
      message: `${vehicle.brand} ${vehicle.model} için ${fmt(args.price)} ₺ doğrudan alım teklifi aldınız.`,
      read: false,
      createdAt: now,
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
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const deal = await ctx.db.get(args.dealId);
    if (!deal) throw new Error('Anlaşma bulunamadı.');
    if (deal.status !== 'pending' && deal.status !== 'countered') throw new Error('Bu anlaşma artık işlem kabul etmiyor.');
    const isGallery = actor._id === deal.galleryOwnerId;
    const isSeller = actor._id === deal.sellerId;
    if (!isGallery && !isSeller) throw new Error('Bu anlaşma için yetkiniz yok.');
    await assertPlayersCanInteract(ctx, deal.galleryOwnerId, deal.sellerId);
    const now = Date.now();
    const addEvent = (type: string, price?: number, commissionRate?: number) => [
      ...deal.events,
      { id: `ev-${uuid()}`, type, actorName: actor.displayName, price, commissionRate, createdAt: now },
    ];

    if (args.action === 'cancel') {
      const isInitiator = deal.initiatedBy === 'seller' ? isSeller : isGallery;
      if (!isInitiator) throw new Error('Teklifi yalnızca gönderen iptal edebilir.');
      await ctx.db.patch(deal._id, { status: 'cancelled', updatedAt: now, events: addEvent('cancelled') });
      return null;
    }

    if (args.action === 'reject') {
      // pending: galeri reddeder. countered: satıcı reddeder.
      if (deal.status === 'pending' && !isGallery) throw new Error('Bekleyen teklifi yalnızca galeri reddedebilir.');
      if (deal.status === 'countered' && !isSeller) throw new Error('Karşı teklifi yalnızca satıcı reddedebilir.');
      await ctx.db.patch(deal._id, { status: 'rejected', updatedAt: now, events: addEvent('rejected') });
      return null;
    }

    if (args.action === 'counter') {
      if (!isGallery || deal.status !== 'pending') throw new Error('Yalnızca galeri, bekleyen teklife karşı teklif verebilir.');
      assertAmount(args.counterPrice ?? 0, deal.mode === 'outright' ? 'Karşı fiyat' : 'Liste fiyatı');
      let counterCommissionRate: number | undefined;
      if (deal.mode === 'consignment') {
        const cap = maxCommissionRate(actor.level);
        counterCommissionRate = args.counterCommissionRate ?? deal.commissionRate ?? cap;
        if (counterCommissionRate <= 0 || counterCommissionRate > cap) throw new Error(`Komisyon %0 ile %${Math.round(cap * 100)} arasında olmalıdır.`);
      }
      await ctx.db.patch(deal._id, {
        status: 'countered', counterPrice: args.counterPrice, counterCommissionRate, updatedAt: now,
        events: addEvent('counter', args.counterPrice, counterCommissionRate),
      });
      await ctx.db.insert('notifications', {
        playerId: deal.sellerId, vehicleGameId: deal.vehicleGameId, type: 'gallery_deal',
        title: 'Galeri karşı teklif verdi',
        message: `${deal.galleryName}, ${fmt(args.counterPrice ?? 0)} ₺ karşı teklif verdi.`,
        read: false, createdAt: now,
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
    // Faz 3: tier'a göre envanter slotu limiti.
    const inventoryLimit = inventorySlots(gallery.level);
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', gallery._id)).take(inventoryLimit);
    if (owned.length >= inventoryLimit) throw new Error(`Envanteriniz dolu (tier limiti ${inventoryLimit}). Önce araç satın.`);
    const seller = await ctx.db.get(deal.sellerId);
    await settleDirectSale(ctx, { buyer: gallery, seller, vehicle, price: finalPrice, source: 'direct' });
    return;
  }

  // Faz 3: tier tabanı + parayla alınan ek slotlar = aktif konsinye limiti.
  const active = await ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', gallery._id)).collect();
  const activeConsignments = active.filter((l) => l.status === 'active' && l.consignedById).length;
  const consignmentLimit = activeConsignmentLimit(gallery.level) + (gallery.gallery?.extraConsignmentSlots ?? 0);
  if (activeConsignments >= consignmentLimit) throw new Error(`Aktif konsinye limitin dolu (${activeConsignments}/${consignmentLimit}). Galeri Kontrol Merkezi'nden konsinye kapasiteni artır.`);

  // consignment: galeri adına aktif ilan oluştur (araç asıl sahipte kalır).
  const gameId = `consign-${uuid()}`;
  await ctx.db.insert('listings', {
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
    // Konsinye ilan galerinin markasıyla listelenir; bilgi ilana denormalize edilir.
    ...galleryListingFields(gallery),
    commissionRate: finalCommissionRate,
    inspectionShared: false,
    postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
    publishedAt: now,
    searchTokens: `${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${vehicle.categoryLabel} ${gallery.city} ${gameId}`.toLowerCase(),
  });
  await ctx.db.insert('notifications', {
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
