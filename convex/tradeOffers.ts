import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { internalMutation, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import schema from './schema';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { checkRateLimit } from './lib/rateLimit';
import { availableBalance } from './lib/balance';
import { assertVehicleAvailable, availabilityEligibility, setVehicleTradeAvailability } from './lib/vehicleAvailability';
import { assertListingMatchesVehicle, rejectActiveOffers } from './lib/listingLifecycle';
import { setListingStatus } from './lib/aggregations';
import { notify } from './lib/notify';
import { resolveVehiclePhotos } from './lib/mappers';
import { transferVehicle } from './lib/trade';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { TRADE_ECONOMY } from '../shared/economyConfig';
import { systemMarketAdmin } from './lib/systemAccounts';
import { normalizeSearchText } from '../shared/search';
import { adjustSystemMetrics, insertTransactionWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { adjustPlayerSummary, patchTradeWithSummary } from './lib/commonCounters';

const ACTIVE_STATUSES = ['pending', 'countered'] as const;
const LIST_LIMIT = 100;

const candidateValidator = v.object({
  id: v.string(),
  title: v.string(),
  year: v.number(),
  mileage: v.number(),
  marketValue: v.number(),
  tradeValue: v.number(),
  feeEstimate: v.number(),
  scrapHistory: v.boolean(),
  hasDamage: v.boolean(),
  photoUrls: v.array(v.string()),
});

const tradeOfferClientValidator = schema.doc('tradeOffers').extend({
  id: v.id('tradeOffers'),
  offeredVehiclePhotoUrl: v.optional(v.string()),
  targetVehiclePhotoUrl: v.optional(v.string()),
});

function isPartsOnly(condition: Doc<'vehicleConditions'> | null) {
  return Boolean(
    condition &&
    condition.repairAttemptOutcome === 'failed' &&
    condition.repairAttemptVersion === (condition.damageVersion ?? 0),
  );
}

export function tradeVehicleValue(
  vehicle: Pick<Doc<'vehicles'>, 'marketValue' | 'lastSalePrice' | 'ownershipHistory'> & { availability?: Doc<'vehicles'>['availability'] },
  condition: Pick<Doc<'vehicleConditions'>, 'damagedParts'> | null,
) {
  const hasDamage = (condition?.damagedParts?.length ?? 0) > 0;
  const scrapHistory = hasDamage && (vehicle.availability?.hasScrapHistory
    ?? vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap' || record.ownerId === 'system-scrap-parts'));
  return {
    hasDamage,
    scrapHistory,
    value: scrapHistory ? Math.max(1, Math.min(vehicle.marketValue, vehicle.lastSalePrice)) : vehicle.marketValue,
  };
}

export function tradeFee(targetValue: number, offeredValue: number) {
  return Math.max(1, Math.round(Math.max(targetValue, offeredValue) * TRADE_ECONOMY.feeRate));
}

async function conditionFor(ctx: QueryCtx | MutationCtx, vehicleGameId: string) {
  return ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).first();
}

async function transferVehicleToSystemMarket(
  ctx: MutationCtx,
  vehicle: Doc<'vehicles'>,
  acquiredPrice: number,
  now: number,
) {
  const ownershipHistory = await recordOwnershipTransition(ctx, {
    vehicle,
    eventKey: `${vehicle.gameId}:trade:${crypto.randomUUID()}`,
    ownerType: 'system',
    ownerId: 'system-market',
    ownerName: 'Sistem Pazarı',
    acquiredAt: now,
    acquiredPrice,
    source: 'trade',
  });
  await recordVehicleOwnershipChange(ctx, vehicle, {
    ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined,
  });
  await ctx.db.patch(vehicle._id, {
    ownerType: 'system',
    ownerId: 'system-market',
    ownerName: 'Sistem Pazarı',
    ownershipSummaryVersion: 1,
    ownershipEventsVersion: 1,
    lastSalePrice: acquiredPrice,
    showcasePhotoStorageId: undefined,
    acquisitionPhotoStorageId: vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId,
    ownershipHistory,
  });
  await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
}

async function toClient(ctx: QueryCtx, offer: Doc<'tradeOffers'>) {
  const [offeredVehiclePhotoUrl, targetVehiclePhotoUrl] = await Promise.all([
    offer.offeredVehiclePhotoStorageId ? ctx.storage.getUrl(offer.offeredVehiclePhotoStorageId) : null,
    offer.targetVehiclePhotoStorageId ? ctx.storage.getUrl(offer.targetVehiclePhotoStorageId) : null,
  ]);
  const status = ACTIVE_STATUSES.includes(offer.status as typeof ACTIVE_STATUSES[number]) && offer.expiresAt <= Date.now()
    ? 'expired' as const
    : offer.status;
  return {
    ...offer,
    status,
    id: offer._id,
    offeredVehiclePhotoUrl: offeredVehiclePhotoUrl ?? undefined,
    targetVehiclePhotoUrl: targetVehiclePhotoUrl ?? undefined,
  };
}

export const myEligibleVehiclesPaged = query({
  args: {
    listingGameId: v.string(),
    query: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(candidateValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.kind === 'emergency' || listing.consignedById || listing.category === 'scrap' || listing.sellerId === 'system-scrap' || listing.sellerId === player._id) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const targetVehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!targetVehicle) return { page: [], isDone: true, continueCursor: '' };

    const result = await ctx.db
      .query('vehicles')
      .withIndex('by_owner', (q) => q.eq('ownerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const search = normalizeSearchText(args.query ?? '');
    const vehicles = result.page.filter((vehicle) => {
      if (vehicle.deletionArchiveState || vehicle.gameId === listing.vehicleGameId) return false;
      if (!search) return true;
      return [vehicle.brand, vehicle.model, vehicle.trim, vehicle.gameId, vehicle.year]
        .some((value) => normalizeSearchText(String(value)).includes(search));
    });
    const now = Date.now();
    const eligible = vehicles.filter((vehicle) => availabilityEligibility(vehicle, now) === 'eligible' && !vehicle.availability?.partsOnly);
    const photos = await resolveVehiclePhotos(ctx, eligible);
    const page = eligible.map((vehicle) => {
      const condition = vehicle.availability?.hasUnrepairedDamage ? { damagedParts: ['materialized'] } : null;
      const valuation = tradeVehicleValue(vehicle, condition);
      return {
        id: vehicle.gameId,
        title: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
        year: vehicle.year,
        mileage: vehicle.mileage,
        marketValue: vehicle.marketValue,
        tradeValue: valuation.value,
        feeEstimate: tradeFee(targetVehicle.marketValue, valuation.value),
        scrapHistory: valuation.scrapHistory,
        hasDamage: valuation.hasDamage,
        photoUrls: photos.get(vehicle.gameId) ?? [],
      };
    });
    return { ...result, page };
  },
});

export const mineAsProposerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(tradeOfferClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('tradeOffers')
      .withIndex('by_proposer_updatedAt', (q) => q.eq('proposerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const blocked = await blockedPlayerIds(ctx, player._id, result.page.map((offer) => offer.recipientId));
    const offers = result.page.filter((offer) => !blocked.has(offer.recipientId));
    return { ...result, page: await Promise.all(offers.map((offer) => toClient(ctx, offer))) };
  },
});

export const mineAsRecipientPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(tradeOfferClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('tradeOffers')
      .withIndex('by_recipient_updatedAt', (q) => q.eq('recipientId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const blocked = await blockedPlayerIds(ctx, player._id, result.page.map((offer) => offer.proposerId));
    const offers = result.page.filter((offer) => !blocked.has(offer.proposerId));
    return { ...result, page: await Promise.all(offers.map((offer) => toClient(ctx, offer))) };
  },
});

// Backward compatibility for installed builds that still call
// `tradeOffers:mine` while bootstrapping the offers screen.
export const mine = query({
  args: {},
  returns: v.array(tradeOfferClientValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const [asProposer, asRecipient] = await Promise.all([
      ctx.db.query('tradeOffers')
        .withIndex('by_proposer_updatedAt', (q) => q.eq('proposerId', player._id))
        .order('desc')
        .take(LIST_LIMIT),
      ctx.db.query('tradeOffers')
        .withIndex('by_recipient_updatedAt', (q) => q.eq('recipientId', player._id))
        .order('desc')
        .take(LIST_LIMIT),
    ]);
    const blocked = await blockedPlayerIds(ctx, player._id, [...asProposer.map((offer) => offer.recipientId), ...asRecipient.map((offer) => offer.proposerId)]);
    const offers = [...new Map(
      [...asProposer, ...asRecipient].map((offer) => [offer._id, offer] as const),
    ).values()]
      .filter((offer) => !blocked.has(offer.proposerId === player._id ? offer.recipientId : offer.proposerId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, LIST_LIMIT);
    return Promise.all(offers.map((offer) => toClient(ctx, offer)));
  },
});

export const forListing = query({
  args: { listingGameId: v.string() },
  returns: v.array(tradeOfferClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const offers = await ctx.db.query('tradeOffers').withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId)).order('desc').take(LIST_LIMIT);
    return Promise.all(offers
      .filter((offer) => offer.proposerId === player._id || offer.recipientId === player._id)
      .map((offer) => toClient(ctx, offer)));
  },
});

export const submit = mutation({
  args: { listingGameId: v.string(), offeredVehicleGameId: v.string(), cashAmount: v.number() },
  returns: v.id('tradeOffers'),
  handler: async (ctx, args) => {
    const proposer = await requirePlayer(ctx);
    await checkRateLimit(ctx, proposer._id, 'submitTradeOffer', 10, 60_000);
    if (!Number.isSafeInteger(args.cashAmount) || args.cashAmount < 0 || args.cashAmount > 1_000_000_000) throw new ConvexError('Nakit farkı geçersiz.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new ConvexError('Bu ilan artık aktif değil.');
    if (listing.kind === 'emergency' || listing.consignedById) throw new ConvexError('Bu ilana takas teklifi verilemez.');
    if (listing.category === 'scrap' || listing.sellerId === 'system-scrap') {
      throw new ConvexError('Hurdalık araçları sabit fiyatlıdır; takas teklifi verilemez.');
    }
    const recipient = listing.sellerType === 'system'
      ? await systemMarketAdmin(ctx)
      : await ctx.db.get(listing.sellerId as Id<'players'>);
    if (!recipient) throw new ConvexError(listing.sellerType === 'system' ? 'Sistem Pazarı takaslarını yönetecek admin hesabı bulunamadı.' : 'İlan sahibi bulunamadı.');
    if (recipient._id === proposer._id) throw new ConvexError('Kendi ilanınıza takas teklifi veremezsiniz.');
    if (listing.sellerType === 'player') await assertPlayersCanInteract(ctx, proposer._id, recipient._id);

    const [targetVehicle, offeredVehicle] = await Promise.all([
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId)).unique(),
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', args.offeredVehicleGameId)).unique(),
    ]);
    if (!targetVehicle || !offeredVehicle) throw new ConvexError('Takas araçlarından biri bulunamadı.');
    assertListingMatchesVehicle(listing, targetVehicle);
    if (offeredVehicle.ownerType !== 'player' || offeredVehicle.ownerId !== proposer._id || offeredVehicle.deletionArchiveState) throw new ConvexError('Yalnızca garajınızdaki aracı takasa sunabilirsiniz.');
    await assertVehicleAvailable(ctx, offeredVehicle.gameId);
    const condition = await conditionFor(ctx, offeredVehicle.gameId);
    if (isPartsOnly(condition)) throw new ConvexError('Tamir denemesi başarısız olmuş parçalık araç takasa konamaz.');
    const existing = await ctx.db.query('tradeOffers').withIndex('by_listing_status', (q) => q.eq('listingGameId', listing.gameId).eq('status', 'pending')).take(100);
    const existingCountered = await ctx.db.query('tradeOffers').withIndex('by_listing_status', (q) => q.eq('listingGameId', listing.gameId).eq('status', 'countered')).take(100);
    if ([...existing, ...existingCountered].some((offer) => offer.proposerId === proposer._id && offer.expiresAt > Date.now())) throw new ConvexError('Bu ilan için zaten aktif takas teklifiniz var.');

    const offeredValuation = tradeVehicleValue(offeredVehicle, condition);
    const feeEstimate = tradeFee(targetVehicle.marketValue, offeredValuation.value);
    if (availableBalance(proposer) < args.cashAmount + feeEstimate) throw new ConvexError('Nakit farkı ve takas işlem bedeli için kullanılabilir bakiyeniz yetersiz.');
    const now = Date.now();
    const offerId = await ctx.db.insert('tradeOffers', {
      listingGameId: listing.gameId,
      targetVehicleGameId: targetVehicle.gameId,
      offeredVehicleGameId: offeredVehicle.gameId,
      proposerId: proposer._id,
      proposerName: proposer.displayName,
      recipientId: recipient._id,
      recipientName: recipient.displayName,
      targetVehicleTitle: `${targetVehicle.brand} ${targetVehicle.model} ${targetVehicle.trim}`,
      offeredVehicleTitle: `${offeredVehicle.brand} ${offeredVehicle.model} ${offeredVehicle.trim}`,
      targetVehicleValue: targetVehicle.marketValue,
      offeredVehicleValue: offeredValuation.value,
      offeredVehicleScrapHistory: offeredValuation.scrapHistory,
      offeredVehiclePhotoStorageId: offeredVehicle.showcasePhotoStorageId ?? offeredVehicle.acquisitionPhotoStorageId,
      targetVehiclePhotoStorageId: listing.mediaStorageIds?.[0] ?? targetVehicle.showcasePhotoStorageId ?? targetVehicle.acquisitionPhotoStorageId,
      cashAmount: args.cashAmount,
      feeEstimate,
      status: 'pending',
      events: [{ id: crypto.randomUUID(), type: 'offer', actorName: proposer.displayName, cashAmount: args.cashAmount, createdAt: now }],
      expiresAt: now + TRADE_ECONOMY.offerTtlMs,
      createdAt: now,
      updatedAt: now,
      summaryCounted: true,
    });
    const insertedOffer = await ctx.db.get(offerId);
    if (insertedOffer) await setVehicleTradeAvailability(ctx, offeredVehicle.gameId, insertedOffer);
    await adjustPlayerSummary(ctx, recipient._id, 'awaitingTrades', 1);
    await notify(ctx, {
      playerId: recipient._id,
      listingGameId: listing.gameId,
      vehicleGameId: targetVehicle.gameId,
      type: 'trade_offer',
      title: listing.sellerType === 'system' ? 'Sistem Pazarı için takas teklifi' : 'Yeni takas teklifi',
      message: `${proposer.displayName}, ${offeredVehicle.brand} ${offeredVehicle.model}${args.cashAmount ? ` + ${args.cashAmount.toLocaleString('tr-TR')} ₺` : ''} teklif etti.`,
      data: { url: `/trade/${listing.gameId}` },
      now,
    });
    return offerId;
  },
});

export const respond = mutation({
  args: {
    tradeOfferId: v.id('tradeOffers'),
    action: v.union(v.literal('accept'), v.literal('reject'), v.literal('counter'), v.literal('accept_counter'), v.literal('cancel')),
    counterCashAmount: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.tradeOfferId);
    if (!offer) throw new ConvexError('Takas teklifi bulunamadı.');
    const isProposer = offer.proposerId === actor._id;
    const isRecipient = offer.recipientId === actor._id;
    if (!isProposer && !isRecipient) throw new ConvexError('Bu takas teklifi için yetkiniz yok.');
    if (!ACTIVE_STATUSES.includes(offer.status as typeof ACTIVE_STATUSES[number])) throw new ConvexError('Bu takas teklifi artık işlem kabul etmiyor.');
    const now = Date.now();
    if (offer.expiresAt <= now) {
      await patchTradeWithSummary(ctx, offer, { status: 'expired', updatedAt: now });
      throw new ConvexError('Takas teklifinin 24 saatlik süresi doldu.');
    }
    if (args.action === 'cancel') {
      if (!isProposer) throw new ConvexError('Teklifi yalnızca gönderen iptal edebilir.');
      await patchTradeWithSummary(ctx, offer, { status: 'cancelled', updatedAt: now, events: [...offer.events, { id: crypto.randomUUID(), type: 'cancelled', actorName: actor.displayName, createdAt: now }] });
      return null;
    }
    if (args.action === 'reject') {
      if ((offer.status === 'pending' && !isRecipient) || (offer.status === 'countered' && !isProposer)) throw new ConvexError('Bu teklifi reddetme yetkiniz yok.');
      await patchTradeWithSummary(ctx, offer, { status: 'rejected', updatedAt: now, events: [...offer.events, { id: crypto.randomUUID(), type: 'rejected', actorName: actor.displayName, createdAt: now }] });
      return null;
    }
    if (args.action === 'counter') {
      if (!isRecipient || offer.status !== 'pending') throw new ConvexError('Yalnızca ilan sahibi bekleyen teklife karşı teklif verebilir.');
      const counter = args.counterCashAmount;
      if (!Number.isSafeInteger(counter) || counter === undefined || counter < 0 || counter > 1_000_000_000) throw new ConvexError('Karşı teklif nakit farkı geçersiz.');
      if (counter === offer.cashAmount) throw new ConvexError('Karşı teklif için mevcut nakit farkından farklı bir tutar yazmalısınız.');
      await patchTradeWithSummary(ctx, offer, { status: 'countered', counterCashAmount: counter, updatedAt: now, events: [...offer.events, { id: crypto.randomUUID(), type: 'counter', actorName: actor.displayName, cashAmount: counter, createdAt: now }] });
      await notify(ctx, { playerId: offer.proposerId, listingGameId: offer.listingGameId, type: 'trade_counter', title: 'Takas karşı teklifi', message: `${actor.displayName}, takas için ${counter.toLocaleString('tr-TR')} ₺ nakit farkı istedi.`, data: { url: `/trade/${offer.listingGameId}` }, now });
      return null;
    }
    if ((args.action === 'accept' && (!isRecipient || offer.status !== 'pending')) || (args.action === 'accept_counter' && (!isProposer || offer.status !== 'countered'))) throw new ConvexError('Bu takası kabul etme yetkiniz yok.');

    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new ConvexError('İlan artık aktif değil.');
    if (listing.sellerType === 'player') await assertPlayersCanInteract(ctx, offer.proposerId, offer.recipientId);
    const [proposer, recipient, targetVehicle, offeredVehicle] = await Promise.all([
      ctx.db.get(offer.proposerId),
      ctx.db.get(offer.recipientId),
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', offer.targetVehicleGameId)).unique(),
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', offer.offeredVehicleGameId)).unique(),
    ]);
    if (!proposer || !recipient || !targetVehicle || !offeredVehicle) throw new ConvexError('Takas taraflarından veya araçlarından biri bulunamadı.');
    assertListingMatchesVehicle(listing, targetVehicle);
    const isSystemTrade = listing.sellerType === 'system';
    const targetOwnerMatches = isSystemTrade
      ? targetVehicle.ownerType === 'system' && targetVehicle.ownerId === listing.sellerId
      : targetVehicle.ownerType === 'player' && targetVehicle.ownerId === recipient._id;
    if (!targetOwnerMatches || offeredVehicle.ownerId !== proposer._id) throw new ConvexError('Araç sahipliği değiştiği için takas tamamlanamadı.');
    await assertVehicleAvailable(ctx, offeredVehicle.gameId, { ignoreTradeOfferId: offer._id });
    const offeredCondition = await conditionFor(ctx, offeredVehicle.gameId);
    if (isPartsOnly(offeredCondition)) throw new ConvexError('Tamir denemesi başarısız olmuş parçalık araç takas edilemez.');
    const offeredValuation = tradeVehicleValue(offeredVehicle, offeredCondition);
    const targetValue = targetVehicle.marketValue;
    const fee = tradeFee(targetValue, offeredValuation.value);
    const cashAmount = args.action === 'accept_counter' ? (offer.counterCashAmount ?? 0) : offer.cashAmount;
    if (availableBalance(proposer) < cashAmount + fee) throw new ConvexError('Teklif verenin nakit farkı ve işlem bedeli için bakiyesi yetersiz.');

    await ctx.db.patch(proposer._id, {
      balance: proposer.balance - cashAmount - fee,
      purchaseCount: proposer.purchaseCount + 1,
      saleCount: proposer.saleCount + 1,
      successfulSaleCount: proposer.successfulSaleCount + 1,
      totalTradeVolume: proposer.totalTradeVolume + targetValue + offeredValuation.value,
      totalProfit: proposer.totalProfit + targetValue - offeredValuation.value - cashAmount - fee,
      showcaseVehicleIds: proposer.showcaseVehicleIds.filter((id) => id !== offeredVehicle.gameId),
    });
    if (!isSystemTrade) {
      await ctx.db.patch(recipient._id, {
        balance: recipient.balance + cashAmount,
        purchaseCount: recipient.purchaseCount + 1,
        saleCount: recipient.saleCount + 1,
        successfulSaleCount: recipient.successfulSaleCount + 1,
        totalTradeVolume: recipient.totalTradeVolume + targetValue + offeredValuation.value,
        totalProfit: recipient.totalProfit + offeredValuation.value + cashAmount - targetValue,
        showcaseVehicleIds: recipient.showcaseVehicleIds.filter((id) => id !== targetVehicle.gameId),
      });
    }
    await adjustSystemMetrics(ctx, { moneySupply: isSystemTrade ? -(cashAmount + fee) : -fee });

    await transferVehicle(ctx, targetVehicle, proposer, targetValue, now, listing.mediaStorageIds?.[0]);
    if (isSystemTrade) await transferVehicleToSystemMarket(ctx, offeredVehicle, offeredValuation.value, now);
    else await transferVehicle(ctx, offeredVehicle, recipient, offeredValuation.value, now);
    await setListingStatus(ctx, listing._id, 'closed');
    await rejectActiveOffers(ctx, listing.gameId, now);
    const settledOffer = await ctx.db.get(offer._id);
    if (!settledOffer) throw new ConvexError('Takas teklifi bulunamadı.');
    await patchTradeWithSummary(ctx, settledOffer, { status: 'accepted', updatedAt: now, feeEstimate: fee, counterCashAmount: args.action === 'accept_counter' ? cashAmount : offer.counterCashAmount, events: [...offer.events, { id: crypto.randomUUID(), type: 'accepted', actorName: actor.displayName, cashAmount, createdAt: now }] });

    const tradeGroupId = `trade-${crypto.randomUUID()}`;
    await insertTransactionWithMetrics(ctx, {
      listingGameId: listing.gameId,
      vehicleGameId: targetVehicle.gameId,
      buyerType: 'player', buyerId: proposer._id, buyerName: proposer.displayName,
      sellerType: isSystemTrade ? 'system' : 'player', sellerId: isSystemTrade ? listing.sellerId : recipient._id, sellerName: isSystemTrade ? listing.sellerName : recipient.displayName,
      price: targetValue, source: 'trade', tradeGroupId, exchangedVehicleGameId: offeredVehicle.gameId,
      tradeCashAmount: cashAmount, tradeFee: fee,
      vehicleTitle: `${targetVehicle.brand} ${targetVehicle.model} ${targetVehicle.trim}`,
      vehicleBrand: targetVehicle.brand,
      listingPublishedAt: listing.publishedAt,
      vehiclePhotoStorageId: listing.mediaStorageIds?.[0] ?? targetVehicle.showcasePhotoStorageId ?? targetVehicle.acquisitionPhotoStorageId,
      completedAt: now,
    });
    await insertTransactionWithMetrics(ctx, {
      listingGameId: `${listing.gameId}-${tradeGroupId}`,
      vehicleGameId: offeredVehicle.gameId,
      buyerType: isSystemTrade ? 'system' : 'player', buyerId: isSystemTrade ? 'system-market' : recipient._id, buyerName: isSystemTrade ? 'Sistem Pazarı' : recipient.displayName,
      sellerType: 'player', sellerId: proposer._id, sellerName: proposer.displayName,
      price: offeredValuation.value, source: 'trade', tradeGroupId, exchangedVehicleGameId: targetVehicle.gameId,
      tradeCashAmount: cashAmount,
      vehicleTitle: `${offeredVehicle.brand} ${offeredVehicle.model} ${offeredVehicle.trim}`,
      vehicleBrand: offeredVehicle.brand,
      vehiclePhotoStorageId: offeredVehicle.showcasePhotoStorageId ?? offeredVehicle.acquisitionPhotoStorageId,
      completedAt: now,
    });
    await Promise.all([
      notify(ctx, { playerId: proposer._id, listingGameId: listing.gameId, type: 'trade_completed', title: 'Takas tamamlandı', message: `${targetVehicle.brand} ${targetVehicle.model} artık garajınızda. ${fee.toLocaleString('tr-TR')} ₺ işlem bedeli kesildi.`, data: { url: '/transaction-history' }, now }),
      notify(ctx, { playerId: recipient._id, listingGameId: listing.gameId, type: 'trade_completed', title: isSystemTrade ? 'Sistem Pazarı takası tamamlandı' : 'Takas tamamlandı', message: isSystemTrade ? `${proposer.displayName} ile yapılan takas tamamlandı; ${offeredVehicle.brand} ${offeredVehicle.model} Sistem Pazarı envanterine geçti.` : `${offeredVehicle.brand} ${offeredVehicle.model} artık garajınızda.${cashAmount ? ` ${cashAmount.toLocaleString('tr-TR')} ₺ hesabınıza eklendi.` : ''}`, data: { url: isSystemTrade ? `/trade/${listing.gameId}` : '/transaction-history' }, now }),
    ]);
    return null;
  },
});

export const rejectClosedBatch = internalMutation({
  args: { listingGameId: v.string() },
  returns: v.object({ rejected: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const [pending, countered] = await Promise.all([
      ctx.db.query('tradeOffers').withIndex('by_listing_status', (q) => q.eq('listingGameId', args.listingGameId).eq('status', 'pending')).take(50),
      ctx.db.query('tradeOffers').withIndex('by_listing_status', (q) => q.eq('listingGameId', args.listingGameId).eq('status', 'countered')).take(50),
    ]);
    const offers = [...pending, ...countered];
    const now = Date.now();
    for (const offer of offers) await patchTradeWithSummary(ctx, offer, { status: 'rejected', updatedAt: now });
    const hasMore = pending.length === 50 || countered.length === 50;
    if (hasMore) await ctx.scheduler.runAfter(0, internal.tradeOffers.rejectClosedBatch, { listingGameId: args.listingGameId });
    return { rejected: offers.length, hasMore };
  },
});

// Süresi dolan aktif takas tekliflerini periyodik olarak kapatır (Paket 12: zaman-bağlı
// durum bayatlığı). `respond` zaten on-demand süre kontrolü yapıyor; bu cron ise kimse
// teklife dokunmasa bile onu 'expired'a çeker. patchTradeWithSummary hem sahiplik özetini
// hem sunulan aracın uygunluğunu günceller (activeTradeOfferId temizlenir) → teklif
// listeleri ve `minePaged`/`mineGallerySaleCandidatesPaged`/`myEligibleVehiclesPaged` gibi
// uygunluk sorguları veri değişimiyle REAKTİF tazelenir; sorguya saat-argümanı geçip her
// istemcide eşzamanlı cache-miss (thundering herd) yaratmaya gerek kalmaz.
// Kendini boşaltan desen: status 'expired'a çekilince satır `by_status_expiresAt`
// aralığından çıkar, bu yüzden cursor gerekmez; batch dolarsa yeniden zamanlanır.
export const expireDue = internalMutation({
  args: {},
  returns: v.object({ expired: v.number(), isDone: v.boolean() }),
  handler: async (ctx) => {
    const now = Date.now();
    let expired = 0;
    let isDone = true;
    for (const status of ACTIVE_STATUSES) {
      const due = await ctx.db
        .query('tradeOffers')
        .withIndex('by_status_expiresAt', (q) => q.eq('status', status).lte('expiresAt', now))
        .take(101);
      for (const offer of due.slice(0, 100)) {
        await patchTradeWithSummary(ctx, offer, { status: 'expired', updatedAt: now });
        expired += 1;
      }
      if (due.length > 100) isDone = false;
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.tradeOffers.expireDue, {});
    return { expired, isDone };
  },
});
