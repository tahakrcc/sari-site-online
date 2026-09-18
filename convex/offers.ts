import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { internalMutation, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { requirePlayer, currentPlayer } from './lib/players';
import { settleSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { assertListingMatchesVehicle, rejectActiveOffers } from './lib/listingLifecycle';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { notify } from './lib/notify';
import schema from './schema';
import { systemMarketAdmin } from './lib/systemAccounts';
import { OFFER_RULES, offerExpiresAt, offerPaymentAmount } from '../shared/offerConfig';
import { adjustPlayerSummary, patchOfferWithSummary } from './lib/commonCounters';

const uuid = () => crypto.randomUUID();
const OFFER_LIST_LIMIT = 100;
const ACTIVE_OFFER_STATUSES = ['pending', 'countered'] as const;
const responseValidator = v.union(
  v.null(),
  v.object({ outcome: v.literal('completed'), price: v.number() }),
  v.object({ outcome: v.literal('awaiting_funds'), price: v.number() }),
  v.object({ outcome: v.literal('expired') }),
);
const offerClientValidator = schema.doc('offers').extend({
  id: v.id('offers'),
  otherAvatar: v.optional(v.string()),
  otherFrame: v.optional(v.string()),
  otherBadge: v.optional(v.string()),
});

export const rejectClosedBatch = internalMutation({
  args: { listingGameId: v.string() },
  returns: v.object({ rejected: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => rejectActiveOffers(ctx, args.listingGameId),
});

export const expire = internalMutation({
  args: { offerId: v.id('offers') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const offer = await ctx.db.get(args.offerId);
    if (!offer || !ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number])) return null;
    const expiresAt = offerExpiresAt(offer.createdAt, offer.expiresAt);
    const now = Date.now();
    if (now < expiresAt) {
      await ctx.scheduler.runAfter(expiresAt - now, internal.offers.expire, { offerId: offer._id });
      return null;
    }
    const settledOffer = await ctx.db.get(offer._id);
    if (!settledOffer) throw new ConvexError('Teklif bulunamadı.');
    await patchOfferWithSummary(ctx, settledOffer, {
      status: 'expired',
      paymentState: undefined,
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'expired', actorName: 'Sistem', createdAt: now }],
    });
    await Promise.all([
      notify(ctx, {
        playerId: offer.buyerId,
        listingGameId: offer.listingGameId,
        vehicleGameId: offer.vehicleGameId,
        type: 'offer_expired',
        title: 'Teklifinin süresi doldu',
        message: '24 saatlik teklif süresi sona erdi. İlan hâlâ açıksa yeni bir teklif verebilirsin.',
        data: { url: `/offer/${offer.listingGameId}` },
        now,
      }),
      notify(ctx, {
        playerId: offer.sellerId as Id<'players'>,
        listingGameId: offer.listingGameId,
        vehicleGameId: offer.vehicleGameId,
        type: 'offer_expired',
        title: 'Teklifin süresi doldu',
        message: `${offer.buyerName} tarafından gönderilen teklif 24 saat sonunda kapandı.`,
        data: { url: `/offer/${offer.listingGameId}` },
        now,
      }),
    ]);
    return null;
  },
});

function clientOfferStatus(offer: Doc<'offers'>) {
  return ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number])
    && offerExpiresAt(offer.createdAt, offer.expiresAt) <= Date.now()
    ? 'expired' as const
    : offer.status;
}

async function toClientOffer(ctx: QueryCtx, offer: Doc<'offers'>, playerId: Id<'players'>) {
  let otherAvatar, otherFrame, otherBadge;
  const otherId = offer.buyerId === playerId ? offer.sellerId : offer.buyerId;
  if (!otherId.startsWith('system-')) {
    const otherPlayer = await ctx.db.get(otherId as Id<'players'>);
    if (otherPlayer) {
      otherAvatar = otherPlayer.avatarStyle;
      otherFrame = otherPlayer.profileFrame;
      otherBadge = otherPlayer.equippedBadgeId;
    }
  }
  return {
    ...offer,
    status: clientOfferStatus(offer),
    expiresAt: offerExpiresAt(offer.createdAt, offer.expiresAt),
    id: offer._id,
    otherAvatar,
    otherFrame,
    otherBadge,
  };
}

export const mineAsBuyerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(offerClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('offers')
      .withIndex('by_buyer_updatedAt', (q) => q.eq('buyerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, player._id, result.page.map((offer) => offer.sellerId));
    const offers = result.page.filter((offer) => !blockedIds.has(offer.sellerId));
    return { ...result, page: await Promise.all(offers.map((offer) => toClientOffer(ctx, offer, player._id))) };
  },
});

export const mineAsSellerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(offerClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('offers')
      .withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const blockedIds = await blockedPlayerIds(ctx, player._id, result.page.map((offer) => offer.buyerId));
    const offers = result.page.filter((offer) => !blockedIds.has(offer.buyerId));
    return { ...result, page: await Promise.all(offers.map((offer) => toClientOffer(ctx, offer, player._id))) };
  },
});

// Backward compatibility for installed builds that still load all of the
// current player's offers through `offers:mine` during app startup.
export const mine = query({
  args: {},
  returns: v.array(offerClientValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const [asBuyer, asSeller] = await Promise.all([
      ctx.db.query('offers')
        .withIndex('by_buyer_updatedAt', (q) => q.eq('buyerId', player._id))
        .order('desc')
        .take(OFFER_LIST_LIMIT),
      ctx.db.query('offers')
        .withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', player._id))
        .order('desc')
        .take(OFFER_LIST_LIMIT),
    ]);
    const blockedIds = await blockedPlayerIds(ctx, player._id, [...asBuyer.map((offer) => offer.sellerId), ...asSeller.map((offer) => offer.buyerId)]);
    const offers = [...new Map(
      [...asBuyer, ...asSeller].map((offer) => [offer._id, offer] as const),
    ).values()]
      .filter((offer) => !blockedIds.has(offer.buyerId === player._id ? offer.sellerId : offer.buyerId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, OFFER_LIST_LIMIT);
    return Promise.all(offers.map((offer) => toClientOffer(ctx, offer, player._id)));
  },
});

export const forListing = query({
  args: { listingGameId: v.string() },
  returns: v.array(offerClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const offers = await ctx.db
      .query('offers')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .take(OFFER_LIST_LIMIT);
    const blockedIds = await blockedPlayerIds(ctx, player._id, offers.map((offer) => offer.buyerId === player._id ? offer.sellerId : offer.buyerId));
    const offersToReturn = offers
      .filter((o) => o.buyerId === player._id || o.sellerId === player._id)
      .filter((o) => !blockedIds.has(o.buyerId === player._id ? o.sellerId : o.buyerId));

    return Promise.all(offersToReturn.map((offer) => toClientOffer(ctx, offer, player._id)));
  },
});

// Alıcı, oyuncu veya Sistem Pazarı ilanına teklif verir. Sistem ilanlarındaki
// karar yetkisi gerçek yönetici hesabına atanır.
export const submit = mutation({
  args: { listingGameId: v.string(), amount: v.number() },
  returns: v.id('offers'),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'submitOffer', 20, 60_000);
    assertAmount(args.amount, 'Teklif');
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!vehicleListing || vehicleListing.status !== 'active') throw new ConvexError('Bu ilan artık aktif değil.');
    if (vehicleListing.kind === 'emergency') throw new ConvexError('Acil Satılık ilanlarında pazarlık ve rezervasyon yapılamaz.');
    if (vehicleListing.category === 'scrap' || vehicleListing.sellerId === 'system-scrap') {
      throw new ConvexError('Hurdalık araçları sabit fiyatlıdır; teklif verilemez.');
    }
    const systemAdmin = vehicleListing.sellerType === 'system' ? await systemMarketAdmin(ctx) : null;
    if (vehicleListing.sellerType === 'system' && !systemAdmin) throw new ConvexError('Sistem Pazarı tekliflerini yönetecek admin hesabı bulunamadı.');
    const sellerId = systemAdmin?._id ?? vehicleListing.sellerId as Id<'players'>;
    if (sellerId === buyer._id) throw new ConvexError('Kendi ilanınıza teklif veremezsiniz.');
    if (vehicleListing.sellerType === 'player') await assertPlayersCanInteract(ctx, buyer._id, sellerId);
    // Teklif alt sınırı yok: 1 TL bile teklif edilebilir. Yalnızca pozitif ve ilan
    // fiyatının altında olmalı. (Satıcı reddedene kadar yeni teklif atılamaz — aşağıda.)
    if (args.amount <= 0 || args.amount >= vehicleListing.price) throw new ConvexError('Teklif, ilan fiyatından düşük ve sıfırdan büyük olmalıdır.');
    if (availableBalance(buyer) < args.amount) throw new ConvexError('Bu teklifi göndermek için bakiyen yetersiz. Para bloke edilmeyecek ancak teklif anında tutarın hesabında bulunması gerekir.');

    const [pending, countered] = await Promise.all([
      ctx.db.query('offers').withIndex('by_listing_buyer_status', (q) => q.eq('listingGameId', vehicleListing.gameId).eq('buyerId', buyer._id).eq('status', 'pending')).take(20),
      ctx.db.query('offers').withIndex('by_listing_buyer_status', (q) => q.eq('listingGameId', vehicleListing.gameId).eq('buyerId', buyer._id).eq('status', 'countered')).take(20),
    ]);
    const now = Date.now();
    if ([...pending, ...countered].some((offer) => offerExpiresAt(offer.createdAt, offer.expiresAt) > now)) {
      throw new ConvexError('Bu ilan için zaten aktif teklifiniz var.');
    }

    const expiresAt = now + OFFER_RULES.ttlMs;
    const id = await ctx.db.insert('offers', {
      listingGameId: vehicleListing.gameId,
      vehicleGameId: vehicleListing.vehicleGameId,
      buyerId: buyer._id,
      buyerName: buyer.displayName,
      sellerType: vehicleListing.sellerType,
      sellerId,
      sellerName: vehicleListing.sellerName,
      askingPrice: vehicleListing.price,
      amount: args.amount,
      status: 'pending',
      events: [{ id: `event-${uuid()}`, type: 'offer', actorName: buyer.displayName, amount: args.amount, createdAt: now }],
      expiresAt,
      createdAt: now,
      updatedAt: now,
      summaryCounted: true,
    });
    await adjustPlayerSummary(ctx, sellerId, 'awaitingOffers', 1);
    await ctx.scheduler.runAt(expiresAt, internal.offers.expire, { offerId: id });
    // satıcıya bildirim (push dahil)
    await notify(ctx, { playerId: sellerId, listingGameId: vehicleListing.gameId, vehicleGameId: vehicleListing.vehicleGameId, type: 'offer', title: vehicleListing.sellerType === 'system' ? 'Sistem Pazarı için yeni teklif' : 'Yeni teklif aldınız', message: `${buyer.displayName} ${new Intl.NumberFormat('tr-TR').format(args.amount)} ₺ teklif verdi.`, data: { url: `/offer/${vehicleListing.gameId}` }, now });
    return id;
  },
});

export const respond = mutation({
  args: {
    offerId: v.id('offers'),
    action: v.union(v.literal('accept'), v.literal('reject'), v.literal('counter'), v.literal('accept_counter')),
    counterAmount: v.optional(v.number()),
  },
  returns: responseValidator,
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer) throw new ConvexError('Teklif bulunamadı.');
    if (!ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number])) throw new ConvexError('Bu teklif artık işlem kabul etmiyor.');
    const isSeller = actor._id === offer.sellerId;
    const isBuyer = actor._id === offer.buyerId;
    if (!isSeller && !isBuyer) throw new ConvexError('Bu teklif için işlem yetkiniz yok.');
    if (offer.sellerType === 'player') await assertPlayersCanInteract(ctx, offer.buyerId, offer.sellerId as Id<'players'>);
    const now = Date.now();
    if (offerExpiresAt(offer.createdAt, offer.expiresAt) <= now) {
      await patchOfferWithSummary(ctx, offer, { status: 'expired', paymentState: undefined, updatedAt: now, events: [...offer.events, { id: `event-${uuid()}`, type: 'expired', actorName: 'Sistem', createdAt: now }] });
      return { outcome: 'expired' as const };
    }

    if (args.action === 'reject') {
      if (offer.status === 'pending' && !isSeller) throw new ConvexError('Bekleyen teklifi yalnızca satıcı reddedebilir.');
      if (offer.status === 'countered' && !isBuyer) throw new ConvexError('Karşı teklifi yalnızca alıcı reddedebilir.');
      await patchOfferWithSummary(ctx, offer, {
        status: 'rejected',
        paymentState: undefined,
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'rejected', actorName: actor.displayName, createdAt: now }],
      });
      return null;
    }

    if (args.action === 'counter') {
      if (!isSeller || offer.status !== 'pending') throw new ConvexError('Yalnızca satıcı bekleyen teklife karşı teklif verebilir.');
      if (offer.paymentState) throw new ConvexError('Bu teklif için önce bakiye bekleme süreci sonuçlanmalıdır.');
      if (args.counterAmount === undefined) throw new ConvexError('Karşı teklif tutarını yazmalısınız.');
      const counter = args.counterAmount;
      assertAmount(counter, 'Karşı teklif');
      if (counter <= offer.amount || counter > offer.askingPrice) throw new ConvexError('Karşı teklif, tekliften yüksek ve ilan fiyatından fazla olmamalıdır.');
      await patchOfferWithSummary(ctx, offer, {
        status: 'countered',
        counterAmount: counter,
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'counter', actorName: actor.displayName, amount: counter, createdAt: now }],
      });
      return null;
    }

    if (offer.paymentState) throw new ConvexError('Bu teklif bakiye bekleme sürecinde. İlgili işlem düğmesini kullanın.');

    // accept / accept_counter -> satış
    if (args.action === 'accept' && (!isSeller || offer.status !== 'pending')) {
      throw new ConvexError('Bekleyen teklifi yalnızca satıcı kabul edebilir.');
    }
    if (args.action === 'accept_counter' && (!isBuyer || offer.status !== 'countered')) throw new ConvexError('Karşı teklifi yalnızca alıcı kabul edebilir.');
    const price = args.action === 'accept_counter' ? offer.counterAmount : offer.amount;
    if (!price) throw new ConvexError('Satış tutarı bulunamadı.');

    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new ConvexError('İlan artık aktif değil.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', offer.vehicleGameId!))
      .unique();
    if (!vehicle) throw new ConvexError('Araç kaydı bulunamadı.');
    if (listing.sellerType !== offer.sellerType || (listing.sellerType === 'player' && listing.sellerId !== offer.sellerId)) {
      throw new ConvexError('Teklifin satıcısı güncel ilanla eşleşmiyor.');
    }
    assertListingMatchesVehicle(listing, vehicle);
    const buyer = await ctx.db.get(offer.buyerId);
    if (!buyer) throw new ConvexError('Alıcı hesabı bulunamadı.');
    if (availableBalance(buyer) < price) {
      await patchOfferWithSummary(ctx, offer, {
        paymentState: 'awaiting_buyer_funds',
        paymentAmount: price,
        sellerAcceptedAt: offer.sellerAcceptedAt ?? now,
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'funds_required', actorName: actor.displayName, amount: price, createdAt: now }],
      });
      await notify(ctx, {
        playerId: offer.buyerId,
        listingGameId: offer.listingGameId,
        vehicleGameId: offer.vehicleGameId,
        type: 'offer_funds_required',
        title: isSeller ? 'Teklifin kabul edildi, bakiye yetersiz' : 'İşlem tamamlanamadı: bakiye yetersiz',
        message: isSeller
          ? 'İlan teklifin kabul aldı ancak paran yetersiz olduğu için işlem gerçekleşmedi. Bakiyeni tamamlayınca satıcıya tekrar bildirim atabilirsin.'
          : 'Karşı teklifi kabul ettin ancak paran yetersiz olduğu için işlem gerçekleşmedi. Bakiyeni tamamlayınca satıcıya bildirebilirsin.',
        data: { url: `/offer/${offer.listingGameId}` },
        now,
      });
      return { outcome: 'awaiting_funds' as const, price };
    }

    await settleSale(ctx, { buyer, listing, vehicle, price, source: 'offer' });

    // settleSale aynı ilandaki aktif teklifleri kapatır; seçili teklifi kabul edildi işaretle.
    const settledOffer = await ctx.db.get(offer._id);
    if (!settledOffer) throw new ConvexError('Teklif bulunamadı.');
    await patchOfferWithSummary(ctx, settledOffer, {
      status: 'accepted',
      paymentState: undefined,
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'accepted', actorName: actor.displayName, amount: price, createdAt: now }],
    });
    return { outcome: 'completed' as const, price };
  },
});

export const withdraw = mutation({
  args: { offerId: v.id('offers') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.buyerId !== buyer._id) throw new ConvexError('Bu teklifi geri çekme yetkiniz yok.');
    if (!ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number])) throw new ConvexError('Bu teklif artık geri çekilemez.');
    const now = Date.now();
    if (offerExpiresAt(offer.createdAt, offer.expiresAt) <= now) throw new ConvexError('Teklifin 24 saatlik süresi doldu.');
    await patchOfferWithSummary(ctx, offer, {
      status: 'cancelled',
      paymentState: undefined,
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'cancelled', actorName: buyer.displayName, createdAt: now }],
    });
    await notify(ctx, {
      playerId: offer.sellerId as Id<'players'>,
      listingGameId: offer.listingGameId,
      vehicleGameId: offer.vehicleGameId,
      type: 'offer_cancelled',
      title: 'Teklif geri çekildi',
      message: `${buyer.displayName} teklifini geri çekti.`,
      data: { url: `/offer/${offer.listingGameId}` },
      now,
    });
    return null;
  },
});

export const notifyFundsReady = mutation({
  args: { offerId: v.id('offers') },
  returns: v.object({ notificationCount: v.number(), nextAllowedAt: v.number() }),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.buyerId !== buyer._id) throw new ConvexError('Bu teklif için bildirim gönderme yetkiniz yok.');
    if (!ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number]) || !offer.paymentState) throw new ConvexError('Bu teklif bakiye bildirimi beklemiyor.');
    const now = Date.now();
    if (offerExpiresAt(offer.createdAt, offer.expiresAt) <= now) throw new ConvexError('Teklifin 24 saatlik süresi doldu.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new ConvexError('İlan artık aktif değil.');
    if (listing.sellerType !== offer.sellerType || (listing.sellerType === 'player' && listing.sellerId !== offer.sellerId)) {
      throw new ConvexError('Teklifin satıcısı güncel ilanla eşleşmiyor.');
    }
    const price = offerPaymentAmount(offer);
    if (availableBalance(buyer) < price) {
      const shortfall = price - availableBalance(buyer);
      throw new ConvexError(`Satıcıya bildirim göndermek için bakiyende ${shortfall.toLocaleString('tr-TR')} ₺ daha bulunmalı.`);
    }
    const count = offer.fundsReadyNotificationCount ?? 0;
    if (count >= OFFER_RULES.fundsReadyNotificationLimit) throw new ConvexError('Bu teklif için satıcıya bildirim gönderme hakkın doldu.');
    const nextAllowedAt = (offer.lastFundsReadyNotifiedAt ?? 0) + OFFER_RULES.fundsReadyNotificationCooldownMs;
    if (nextAllowedAt > now) {
      const minutes = Math.max(1, Math.ceil((nextAllowedAt - now) / 60_000));
      throw new ConvexError(`Satıcıya ${minutes} dakika sonra tekrar bildirim gönderebilirsin.`);
    }
    await checkRateLimit(ctx, buyer._id, 'offerFundsReady', 6, 60_000);
    const notificationCount = count + 1;
    await patchOfferWithSummary(ctx, offer, {
      paymentState: 'buyer_ready',
      fundsReadyNotificationCount: notificationCount,
      lastFundsReadyNotifiedAt: now,
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'buyer_ready', actorName: buyer.displayName, amount: price, createdAt: now }],
    });
    await notify(ctx, {
      playerId: offer.sellerId as Id<'players'>,
      listingGameId: offer.listingGameId,
      vehicleGameId: offer.vehicleGameId,
      type: 'offer_buyer_ready',
      title: 'Alıcı bakiyesini hazırladı',
      message: `${buyer.displayName}, ${price.toLocaleString('tr-TR')} ₺ tutarındaki satış için bakiyesinin hazır olduğunu bildirdi. Satışı tamamlamak için teklifi kontrol et.`,
      data: { url: `/offer/${offer.listingGameId}` },
      now,
    });
    return { notificationCount, nextAllowedAt: now + OFFER_RULES.fundsReadyNotificationCooldownMs };
  },
});

export const completeAfterFunds = mutation({
  args: { offerId: v.id('offers') },
  returns: responseValidator,
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.sellerId !== seller._id) throw new ConvexError('Bu satışı tamamlama yetkiniz yok.');
    if (!ACTIVE_OFFER_STATUSES.includes(offer.status as typeof ACTIVE_OFFER_STATUSES[number]) || offer.paymentState !== 'buyer_ready') throw new ConvexError('Alıcı henüz bakiyesinin hazır olduğunu bildirmedi.');
    const now = Date.now();
    if (offerExpiresAt(offer.createdAt, offer.expiresAt) <= now) throw new ConvexError('Teklifin 24 saatlik süresi doldu.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new ConvexError('İlan artık aktif değil.');
    if (listing.sellerType !== offer.sellerType || (listing.sellerType === 'player' && listing.sellerId !== offer.sellerId)) {
      throw new ConvexError('Teklifin satıcısı güncel ilanla eşleşmiyor.');
    }
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', offer.vehicleGameId)).unique();
    if (!vehicle) throw new ConvexError('Araç kaydı bulunamadı.');
    assertListingMatchesVehicle(listing, vehicle);
    const buyer = await ctx.db.get(offer.buyerId);
    if (!buyer) throw new ConvexError('Alıcı hesabı bulunamadı.');
    const price = offerPaymentAmount(offer);
    if (availableBalance(buyer) < price) {
      await patchOfferWithSummary(ctx, offer, {
        paymentState: 'awaiting_buyer_funds',
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'funds_required', actorName: seller.displayName, amount: price, createdAt: now }],
      });
      await notify(ctx, {
        playerId: offer.buyerId,
        listingGameId: offer.listingGameId,
        vehicleGameId: offer.vehicleGameId,
        type: 'offer_funds_required',
        title: 'Bakiye yeniden yetersiz kaldı',
        message: 'Satıcı işlemi tamamlamayı denedi ancak bakiyen artık yeterli olmadığı için satış gerçekleşmedi. Bakiyeni tamamlayınca yeniden bildirebilirsin.',
        data: { url: `/offer/${offer.listingGameId}` },
        now,
      });
      return { outcome: 'awaiting_funds' as const, price };
    }
    await settleSale(ctx, { buyer, listing, vehicle, price, source: 'offer' });
    const settledOffer = await ctx.db.get(offer._id);
    if (!settledOffer) throw new ConvexError('Teklif bulunamadı.');
    await patchOfferWithSummary(ctx, settledOffer, {
      status: 'accepted',
      paymentState: undefined,
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'accepted', actorName: seller.displayName, amount: price, createdAt: now }],
    });
    return { outcome: 'completed' as const, price };
  },
});
