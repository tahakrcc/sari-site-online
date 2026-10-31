import { v, type Infer } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, type MutationCtx, type QueryCtx } from './_generated/server';
import { mutation, internalMutation } from './functions';
import type { Doc } from './_generated/dataModel';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { systemBuyoutPrice, systemSourceAcquisitionPrice } from '../shared/systemBuyout';
import { assertListingMatchesVehicle, rejectActiveOffers } from './lib/listingLifecycle';
import { setListingStatus } from './lib/aggregations';
import { applyXpAndPatch } from './lib/playerXp';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { insertTransactionWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';
import { enqueueListingReportCleanup } from './lib/listingReportCleanup';
import { requirePlayer } from './lib/players';
import { notify } from './lib/notify';
import { minimumOfferAmount } from '../shared/offerConfig';

const KEY = 'default';
const BATCH = 20;
const withinDailyBudget = (budget: number, total: number) => budget === 0 || total <= budget;
function purchaseMarketPercent(marketValue: number, settings: { maximumAskPercent: number;
  affordableMarketValueLimit?: number; affordableExtraPercent?: number }) {
  const bonus = marketValue <= (settings.affordableMarketValueLimit ?? 1_000_000)
    ? (settings.affordableExtraPercent ?? 0) : 0;
  return Math.min(150, settings.maximumAskPercent + bonus);
}
const defaults = {
  enabled: false,
  minimumAgeMinutes: 120,
  purchaseProbabilityPercent: 25,
  maximumAskPercent: 85,
  affordableMarketValueLimit: 1_000_000,
  affordableExtraPercent: 0,
  dailyMaximum: 2,
  dailyBudget: 5_000_000,
  resaleDelayMinutes: 30,
  directPurchaseEnabled: true,
  offerEnabled: false,
  offerMaximumAskPercent: 105,
  offerProbabilityPercent: 20,
  notifyOnOffer: true,
  dryRun: true,
  stageProbabilities: [15, 30, 50, 70],
};

export const settingsValidator = v.object({
  enabled: v.boolean(), minimumAgeMinutes: v.number(), purchaseProbabilityPercent: v.number(),
  maximumAskPercent: v.number(), affordableMarketValueLimit: v.optional(v.number()),
  affordableExtraPercent: v.optional(v.number()), dailyMaximum: v.number(), dailyBudget: v.number(),
  resaleDelayMinutes: v.number(),
  directPurchaseEnabled: v.boolean(), offerEnabled: v.boolean(), offerMaximumAskPercent: v.number(),
  offerProbabilityPercent: v.number(), notifyOnOffer: v.boolean(),
  dryRun: v.boolean(), stageProbabilities: v.array(v.number()),
});
const settingsViewValidator = settingsValidator.extend({ boughtToday: v.number(), spentToday: v.number(),
  reservedBudget: v.number(), reservedCount: v.number(), dayKey: v.string(), enabledAt: v.optional(v.number()) });

function istanbulDay(now: number) {
  return new Date(now + 3 * 60 * 60_000).toISOString().slice(0, 10);
}

function validateSettings(s: Infer<typeof settingsValidator>) {
  const number = (value: number, min: number, max: number, label: string) => {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${label}: ${min}–${max} arasında tam sayı olmalıdır.`);
  };
  number(s.minimumAgeMinutes, 30, 7 * 24 * 60, 'Bekleme süresi');
  number(s.purchaseProbabilityPercent, 0, 100, 'Satın alma olasılığı');
  number(s.maximumAskPercent, 1, 150, 'Azami ilan/piyasa oranı');
  if (s.affordableMarketValueLimit !== undefined) number(s.affordableMarketValueLimit, 0, 10_000_000, 'Uygun fiyatlı araç eşiği');
  if (s.affordableExtraPercent !== undefined) number(s.affordableExtraPercent, 0, 30, 'Uygun fiyatlı araç ek yüzdesi');
  number(s.dailyMaximum, 0, 500, 'Günlük işlem sayısı');
  number(s.dailyBudget, 0, 1_000_000_000, 'Günlük bütçe');
  number(s.resaleDelayMinutes, 1, 7 * 24 * 60, 'Yeniden satış beklemesi');
  number(s.offerMaximumAskPercent, s.maximumAskPercent, 150, 'Teklif için azami ilan/piyasa oranı');
  number(s.offerProbabilityPercent, 0, 100, 'Teklif olasılığı');
  if (s.stageProbabilities.length !== 4) throw new Error('Dört şans basamağı girilmelidir.');
  s.stageProbabilities.forEach((value, index) => number(value, 0, 100, `${index + 1}. basamak olasılığı`));
  for (let i = 1; i < 4; i += 1) {
    if (s.stageProbabilities[i] < s.stageProbabilities[i - 1]) throw new Error('Şans basamakları azalmamalıdır.');
  }
}

function chance(listingId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < listingId.length; i += 1) hash = Math.imul(hash ^ listingId.charCodeAt(i), 16777619) >>> 0;
  return hash % 100;
}

export const getSettings = query({
  args: {}, returns: settingsViewValidator,
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    return {
      enabled: row?.enabled ?? defaults.enabled,
      minimumAgeMinutes: row?.minimumAgeMinutes ?? defaults.minimumAgeMinutes,
      purchaseProbabilityPercent: row?.purchaseProbabilityPercent ?? defaults.purchaseProbabilityPercent,
      maximumAskPercent: row?.maximumAskPercent ?? defaults.maximumAskPercent,
      affordableMarketValueLimit: row?.affordableMarketValueLimit ?? defaults.affordableMarketValueLimit,
      affordableExtraPercent: row?.affordableExtraPercent ?? defaults.affordableExtraPercent,
      dailyMaximum: row?.dailyMaximum ?? defaults.dailyMaximum,
      dailyBudget: row?.dailyBudget ?? defaults.dailyBudget,
      resaleDelayMinutes: row?.resaleDelayMinutes ?? defaults.resaleDelayMinutes,
      directPurchaseEnabled: row?.directPurchaseEnabled ?? defaults.directPurchaseEnabled,
      offerEnabled: row?.offerEnabled ?? defaults.offerEnabled,
      offerMaximumAskPercent: row?.offerMaximumAskPercent ?? defaults.offerMaximumAskPercent,
      offerProbabilityPercent: row?.offerProbabilityPercent ?? defaults.offerProbabilityPercent,
      notifyOnOffer: row?.notifyOnOffer ?? defaults.notifyOnOffer,
      dryRun: row?.dryRun ?? defaults.dryRun,
      stageProbabilities: row?.stageProbabilities ?? defaults.stageProbabilities,
      enabledAt: row?.enabledAt,
      reservedBudget: row?.reservedBudget ?? 0, reservedCount: row?.reservedCount ?? 0,
      boughtToday: row?.boughtToday ?? 0, spentToday: row?.spentToday ?? 0, dayKey: row?.dayKey ?? '',
    };
  },
});

export const saveSettings = mutation({
  args: { settings: settingsValidator }, returns: v.null(),
  handler: async (ctx, { settings }) => {
    const admin = await requireAdmin(ctx);
    validateSettings(settings);
    const row = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    const now = Date.now();
    const persistedSettings = { ...settings,
      affordableMarketValueLimit: settings.affordableMarketValueLimit ?? row?.affordableMarketValueLimit ?? defaults.affordableMarketValueLimit,
      affordableExtraPercent: settings.affordableExtraPercent ?? row?.affordableExtraPercent ?? defaults.affordableExtraPercent,
    };
    if (row) await ctx.db.patch(row._id, { ...persistedSettings,
      enabledAt: settings.enabled ? (row.enabled ? row.enabledAt ?? now : now) : undefined,
      legacyScanStartedAt: settings.enabled && row.enabled ? row.legacyScanStartedAt : undefined,
      cursor: settings.enabled && row.enabled ? row.cursor : undefined, updatedAt: now });
    else await ctx.db.insert('systemBuyerSettings', {
      key: KEY, ...persistedSettings, enabledAt: settings.enabled ? now : undefined,
      dayKey: istanbulDay(now), boughtToday: 0, spentToday: 0,
      reservedBudget: 0, reservedCount: 0, updatedAt: now,
    });
    await recordAdminAction(ctx, admin, { action: 'system_buyer_settings', detail: settings.enabled ? 'Sistem Alıcısı açık' : 'Sistem Alıcısı kapalı' });
    return null;
  },
});

// One-time live tuning approved by the owner. The CLI can run this internal
// mutation without borrowing a browser admin session; all activity counters
// and existing safeguards remain unchanged.
export const applyApprovedAffordableTuning = internalMutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (!row) throw new Error('Sistem Alıcısı ayarı bulunamadı.');
    await ctx.db.patch(row._id, {
      dailyMaximum: 500,
      affordableMarketValueLimit: 1_000_000,
      affordableExtraPercent: 15,
      updatedAt: Date.now(),
    });
    return null;
  },
});

const decisionView = v.object({ listingGameId: v.string(), vehicleGameId: v.string(), status: v.string(), reason: v.string(),
  price: v.optional(v.number()), initialOfferPrice: v.optional(v.number()), counterPrice: v.optional(v.number()),
  counteredAt: v.optional(v.number()), askingPrice: v.optional(v.number()), askingPriceIsSnapshot: v.boolean(),
  sellerUsername: v.string(), vehicleTitle: v.string(), marketValue: v.number(), decidedAt: v.number(),
  resaleListingGameId: v.optional(v.string()) });

async function decisionForAdmin(ctx: QueryCtx, row: Doc<'systemBuyerDecisions'>) {
  const [seller, listing] = await Promise.all([
    ctx.db.get(row.sellerId),
    ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', row.listingGameId)).unique(),
  ]);
  return { listingGameId: row.listingGameId, vehicleGameId: row.vehicleGameId,
    sellerUsername: seller?.username ?? 'Silinmiş kullanıcı',
    vehicleTitle: listing ? `${listing.brand} ${listing.model}` : 'Araç kaydı bulunamadı',
    status: row.status, reason: row.reason, price: row.price, initialOfferPrice: row.initialOfferPrice,
    counterPrice: row.counterPrice, counteredAt: row.counteredAt,
    askingPrice: row.askingPrice ?? listing?.price, askingPriceIsSnapshot: row.askingPrice !== undefined,
    marketValue: row.marketValue, decidedAt: row.decidedAt, resaleListingGameId: row.resaleListingGameId };
}

export const recentDecisions = query({
  args: {}, returns: v.array(decisionView),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('systemBuyerDecisions').withIndex('by_decidedAt').order('desc').take(30);
    return Promise.all(rows.map(row => decisionForAdmin(ctx, row)));
  },
});

export const decisionsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(decisionView),
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    const page = await ctx.db.query('systemBuyerDecisions').withIndex('by_decidedAt').order('desc').paginate(paginationOpts);
    return { ...page, page: await Promise.all(page.page.map(row => decisionForAdmin(ctx, row))) };
  },
});

export const manualReview = query({
  args: {},
  returns: v.array(v.object({ listingGameId: v.string(), sellerUsername: v.string(), vehicleTitle: v.string(),
    price: v.number(), marketValue: v.number(), deviationPercent: v.number(), decidedAt: v.number(),
    reason: v.string() })),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('systemBuyerDecisions').withIndex('by_status_decidedAt', q =>
      q.eq('status', 'manual_review')).order('desc').take(50);
    const result = [];
    for (const row of rows) {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', row.listingGameId)).unique();
      if (listing?.status !== 'active' || listing.sellerType !== 'player') continue;
      const seller = await ctx.db.get(row.sellerId);
      const price = listing.price;
      result.push({ listingGameId: row.listingGameId, sellerUsername: seller?.username ?? 'Silinmiş kullanıcı',
        vehicleTitle: `${listing.brand} ${listing.model}`, price, marketValue: row.marketValue,
        deviationPercent: row.marketValue > 0 ? Math.round((price / row.marketValue - 1) * 100) : 0,
        decidedAt: row.decidedAt, reason: row.reason });
    }
    return result;
  },
});

async function buy(ctx: MutationCtx, listing: Doc<'listings'>, vehicle: Doc<'vehicles'>,
  seller: Doc<'players'>, price: number, now: number,
  offer?: Doc<'systemBuyerDecisions'>) {
  const xp = await applyXpAndPatch(ctx, seller, [{ reason: 'sale', label: 'Satış', amount: 50 }], {
    balance: seller.balance + price, saleCount: seller.saleCount + 1,
    successfulSaleCount: seller.successfulSaleCount + 1,
    totalTradeVolume: seller.totalTradeVolume + price,
    totalProfit: seller.totalProfit + Math.max(0, price - vehicle.lastSalePrice),
  });
  await recordWeeklyActivity(ctx, seller, { sales: 1, profit: Math.max(0, price - vehicle.lastSalePrice),
    volume: price, xp: xp.xp - seller.xp, trades: 1 }, now);
  const ownershipHistory = await recordOwnershipTransition(ctx, {
    vehicle, eventKey: `${vehicle.gameId}:system-buyer:${listing.gameId}`,
    ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Alıcısı',
    acquiredAt: now, acquiredPrice: price, source: 'admin',
  });
  await recordVehicleOwnershipChange(ctx, vehicle, { ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined });
  await ctx.db.patch(vehicle._id, { ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Alıcısı',
    ownershipSummaryVersion: 1, ownershipEventsVersion: 1, lastSalePrice: price,
    showcasePhotoStorageId: undefined, acquisitionPhotoStorageId: undefined, ownershipHistory });
  await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
  await setListingStatus(ctx, listing._id, 'closed');
  await rejectActiveOffers(ctx, listing.gameId, now);
  await enqueueListingReportCleanup(ctx, listing.gameId);
  await insertTransactionWithMetrics(ctx, {
    listingGameId: listing.gameId, vehicleGameId: vehicle.gameId,
    buyerType: 'system', buyerId: 'system-market', buyerName: 'Sistem Alıcısı',
    sellerType: 'player', sellerId: seller._id, sellerName: seller.displayName,
    price, source: 'listing', vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
    vehicleBrand: vehicle.brand, listingPublishedAt: listing.publishedAt,
    sellerAccounting: { acquisition: vehicle.lastSalePrice, saleFees: 0, proceeds: price, margin: price - vehicle.lastSalePrice },
    completedAt: now,
  });
  await insertNotification(ctx, { playerId: seller._id, type: 'sale', title: 'Aracın satıldı',
    message: `${vehicle.brand} ${vehicle.model} aracın Sistem Alıcısı tarafından ${new Intl.NumberFormat('tr-TR').format(price)} ₺'ye satın alındı.`,
    read: false, createdAt: now });
  if (offer) await ctx.db.patch(offer._id, { status: 'bought', reason: 'Satıcı sistem teklifini kabul etti.',
    price, expiresAt: undefined });
  else {
    const previous = await ctx.db.query('systemBuyerDecisions').withIndex('by_listingGameId', q => q.eq('listingGameId', listing.gameId)).unique();
    const decision = { status: 'bought' as const, reason: 'Bekleme, fiyat ve olasılık koşulları sağlandı.',
      price, marketValue: vehicle.marketValue, decidedAt: now };
    if (previous) await ctx.db.patch(previous._id, decision);
    else await ctx.db.insert('systemBuyerDecisions', { listingGameId: listing.gameId, vehicleGameId: vehicle.gameId,
      sellerId: seller._id, ...decision });
  }
}

export const tick = internalMutation({
  args: {}, returns: v.object({ scanned: v.number(), bought: v.number() }),
  handler: async (ctx) => {
    const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (!settings?.enabled) return { scanned: 0, bought: 0 };
    const now = Date.now();
    // Eski ayar satırları, ilk çalışmada geçmiş ilanları topluca satın alamaz.
    if (!settings.enabledAt) {
      await ctx.db.patch(settings._id, { enabledAt: now, cursor: undefined });
      return { scanned: 0, bought: 0 };
    }
    // İlk canlı taramada eski ilanlara yeni bir başlangıç zamanı ver. Böylece
    // yıllanmış ilanlar doğrudan 5. saat basamağına atlamaz.
    if (!settings.legacyScanStartedAt) {
      await ctx.db.patch(settings._id, { legacyScanStartedAt: now, cursor: undefined });
      return { scanned: 0, bought: 0 };
    }
    const dayKey = istanbulDay(now);
    let boughtToday = settings.dayKey === dayKey ? settings.boughtToday : 0;
    let spentToday = settings.dayKey === dayKey ? settings.spentToday : 0;
    let reservedBudget = settings.reservedBudget;
    let reservedCount = settings.reservedCount;
    const thresholds = [30, 45, 90, 180, 300];
    const probabilities = settings.stageProbabilities ?? defaults.stageProbabilities;
    // A moving publishedAt upper bound changes the query on every tick and
    // invalidates the saved Convex pagination cursor. Filter young rows below.
    const loadPage = (cursor: string | null) => ctx.db.query('listings')
      .withIndex('by_status_sellerType_publishedAt', q =>
        q.eq('status', 'active').eq('sellerType', 'player'))
      .order('desc').paginate({ cursor, numItems: BATCH });
    let page;
    try {
      page = await loadPage(settings.cursor ?? null);
    } catch (error) {
      if (!settings.cursor || !String(error).includes('InvalidCursor')) throw error;
      // A cursor written by the old query cannot be reused after this fix.
      page = await loadPage(null);
    }
    let bought = 0;
    for (const listing of page.page) {
      const effectivePublishedAt = listing.publishedAt < settings.enabledAt
        ? settings.legacyScanStartedAt : listing.publishedAt;
      if (now - effectivePublishedAt < thresholds[0] * 60_000) continue;
      if (listing.sellerType !== 'player' || listing.kind || listing.consignedById || listing.suspendedByBanAt) continue;
      const previous = await ctx.db.query('systemBuyerDecisions').withIndex('by_listingGameId', q => q.eq('listingGameId', listing.gameId)).unique();
      if (previous && !['watching', 'manual_review', 'skipped'].includes(previous.status)) continue;
      const sellerId = ctx.db.normalizeId('players', listing.sellerId);
      if (!sellerId) continue;
      const seller = await ctx.db.get(sellerId);
      if (!seller || seller.role !== 'player' || seller.username.trim().toLocaleLowerCase('tr-TR') === 'admin_tk'
        || seller.banPermanent || (seller.bannedUntil ?? 0) > now) continue;
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
      if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== seller._id || vehicle.rarity !== 'standard'
        || vehicle.deletionArchiveState || (vehicle.availability?.hasUnrepairedDamage ?? false)) continue;
      assertListingMatchesVehicle(listing, vehicle);
      const humanOffer = await ctx.db.query('offers').withIndex('by_listing_status', q =>
        q.eq('listingGameId', listing.gameId).eq('status', 'pending')).first();
      const humanTrade = await ctx.db.query('tradeOffers').withIndex('by_listing_status', q =>
        q.eq('listingGameId', listing.gameId).eq('status', 'pending')).first();
      const counteredOffer = await ctx.db.query('offers').withIndex('by_listing_status', q =>
        q.eq('listingGameId', listing.gameId).eq('status', 'countered')).first();
      const counteredTrade = await ctx.db.query('tradeOffers').withIndex('by_listing_status', q =>
        q.eq('listingGameId', listing.gameId).eq('status', 'countered')).first();
      if (humanOffer || humanTrade || counteredOffer || counteredTrade) continue;
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
      if ((condition?.damagedParts?.length ?? 0) > 0) continue;
      const safePrice = systemBuyoutPrice(vehicle.marketValue, condition,
        systemSourceAcquisitionPrice(vehicle.ownershipHistory), purchaseMarketPercent(vehicle.marketValue, settings));
      if (!safePrice || !Number.isSafeInteger(listing.price) || listing.price <= 0) continue;
      // The administrator's listing/market percentage defines direct-purchase eligibility.
      // The condition-based safe price applies to offers, not to an approved direct buy.
      const directPurchaseLimit = Math.floor(vehicle.marketValue
        * purchaseMarketPercent(vehicle.marketValue, settings) / 100);
      const record = async (status: 'watching' | 'manual_review', reason: string, attemptedStages: number[]) => {
        if (previous?.status === status && previous.reason === reason && previous.price === listing.price
          && previous.marketValue === vehicle.marketValue
          && JSON.stringify(previous.attemptedStages ?? []) === JSON.stringify(attemptedStages)) return;
        const decision = { status, reason, price: listing.price, marketValue: vehicle.marketValue,
          attemptedStages, decidedAt: now };
        if (previous) await ctx.db.patch(previous._id, decision);
        else await ctx.db.insert('systemBuyerDecisions', { listingGameId: listing.gameId,
          vehicleGameId: vehicle.gameId, sellerId: seller._id, ...decision });
      };
      if (listing.price > directPurchaseLimit || !settings.directPurchaseEnabled) {
        const ageMinutes = (now - effectivePublishedAt) / 60_000;
        // Leave room for a seller counteroffer while honoring the same 80% floor as player offers.
        const offerPrice = Math.min(safePrice, minimumOfferAmount(listing.price));
        const meetsPlayerOfferMinimum = offerPrice >= minimumOfferAmount(listing.price);
        const withinOfferRange = settings.offerEnabled && ageMinutes >= settings.minimumAgeMinutes
          && listing.price <= Math.floor(vehicle.marketValue * settings.offerMaximumAskPercent / 100)
          && meetsPlayerOfferMinimum;
        const offerPossible = withinOfferRange
          && chance(`${listing.gameId}:offer`) < settings.offerProbabilityPercent;
        if (offerPossible && reservedCount < settings.dailyMaximum
          && withinDailyBudget(settings.dailyBudget, spentToday + reservedBudget + offerPrice)) {
          if (settings.dryRun ?? true) {
            await record('manual_review', `Deneme modu: ${offerPrice} ₺ sistem teklifi adayı.`, previous?.attemptedStages ?? []);
          } else {
            const offer = { status: 'offered' as const, reason: 'Satıcıya 24 saat geçerli otomatik alım teklifi gönderildi.',
              price: offerPrice, initialOfferPrice: offerPrice, askingPrice: listing.price, marketValue: vehicle.marketValue,
              decidedAt: now, expiresAt: now + 24 * 3600_000 };
            if (previous) await ctx.db.patch(previous._id, offer);
            else await ctx.db.insert('systemBuyerDecisions', { listingGameId: listing.gameId,
              vehicleGameId: vehicle.gameId, sellerId: seller._id, ...offer });
            reservedBudget += offerPrice;
            reservedCount += 1;
            if (settings.notifyOnOffer) await notify(ctx, { playerId: seller._id, listingGameId: listing.gameId,
              vehicleGameId: vehicle.gameId, type: 'system_buyer_offer', title: 'Sistem Alıcısı teklif verdi',
              message: `${vehicle.brand} ${vehicle.model} için ${new Intl.NumberFormat('tr-TR').format(offerPrice)} ₺ teklifin var. 24 saat içinde ilanından yanıtlayabilirsin.`,
              data: { url: `/listing/${listing.gameId}` }, now });
          }
          continue;
        }
        if (withinOfferRange) await record('watching', offerPossible
          ? 'Teklif bütçesi dolu; ilan yeniden değerlendirilecek.'
          : 'Teklif olasılığı tutmadı; ilan yeniden değerlendirilecek.', previous?.attemptedStages ?? []);
        else await record('manual_review', !meetsPlayerOfferMinimum
          ? 'Güvenli alım tutarı ilan fiyatının %80 altında; sistem teklif veremez.'
          : !settings.directPurchaseEnabled && listing.price <= directPurchaseLimit
            ? 'Doğrudan alım kapalı; sistem teklifi verilemedi.'
            : 'Fiyat otomatik alım ve teklif sınırlarının dışında.', previous?.attemptedStages ?? []);
        continue;
      }
      const ageMinutes = (now - effectivePublishedAt) / 60_000;
      const stage = thresholds.reduce((result, threshold, index) => ageMinutes >= threshold ? index : result, -1);
      const attempted = previous?.attemptedStages ?? [];
      if (attempted.includes(stage)) continue;
      if (!settings.directPurchaseEnabled) continue;
      if (boughtToday >= settings.dailyMaximum
        || !withinDailyBudget(settings.dailyBudget, spentToday + reservedBudget + listing.price)) {
        await record('watching', 'Günlük adet veya bütçe sınırı dolu; uygun olunca tekrar değerlendirilecek.', attempted);
        continue;
      }
      const probability = stage === 4 ? 100 : probabilities[stage];
      const succeeds = chance(`${listing.gameId}:${stage}`) < probability;
      if (settings.dryRun ?? true) {
        await record('watching', succeeds ? `Deneme modu: ${stage + 1}. basamakta alım adayı.` :
          `Deneme modu: ${stage + 1}. basamakta alım yok.`, attempted);
        continue;
      }
      if (!succeeds) {
        await record('watching', `${stage + 1}. basamak olasılığı tutmadı; sonraki basamak beklenecek.`, [...attempted, stage]);
        continue;
      }
      await buy(ctx, listing, vehicle, seller, listing.price, now);
      boughtToday += 1; spentToday += listing.price; bought += 1;
    }
    await ctx.db.patch(settings._id, { cursor: page.isDone ? undefined : page.continueCursor,
      dayKey, boughtToday, spentToday, reservedBudget, reservedCount });
    return { scanned: page.page.length, bought };
  },
});

const offerViewValidator = v.union(v.null(), v.object({ amount: v.number(), expiresAt: v.number(),
  listingGameId: v.string() }));

export const offerForMyListing = query({
  args: { listingGameId: v.string() }, returns: offerViewValidator,
  handler: async (ctx, { listingGameId }) => {
    const seller = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerId !== seller._id) return null;
    const decision = await ctx.db.query('systemBuyerDecisions').withIndex('by_listingGameId', q => q.eq('listingGameId', listingGameId)).unique();
    return decision?.status === 'offered' && decision.price && decision.expiresAt
      ? { amount: decision.price, expiresAt: decision.expiresAt, listingGameId } : null;
  },
});

export const offersForMe = query({
  args: {},
  returns: v.array(v.object({ id: v.id('systemBuyerDecisions'), listingGameId: v.string(),
    vehicleTitle: v.string(), amount: v.number(), askingPrice: v.optional(v.number()),
    counterPrice: v.optional(v.number()), status: v.string(), expiresAt: v.optional(v.number()),
    decidedAt: v.number() })),
  handler: async (ctx) => {
    const seller = await requirePlayer(ctx);
    const statuses = ['offered', 'declined', 'expired', 'bought'] as const;
    const lanes = await Promise.all(statuses.map(status => ctx.db.query('systemBuyerDecisions')
      .withIndex('by_seller_status_decidedAt', q => q.eq('sellerId', seller._id).eq('status', status))
      .order('desc').take(25)));
    const rows = lanes.flat().filter(row => row.price !== undefined && (
      row.status !== 'bought' || row.reason === 'Satıcı sistem teklifini kabul etti.'
    )).sort((a, b) => b.decidedAt - a.decidedAt).slice(0, 50);
    return Promise.all(rows.map(async row => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', row.listingGameId)).unique();
      return { id: row._id, listingGameId: row.listingGameId,
        vehicleTitle: listing ? `${listing.brand} ${listing.model} ${listing.trim}` : 'Araç ilanı',
        amount: row.initialOfferPrice ?? row.price!, askingPrice: row.askingPrice ?? listing?.price,
        counterPrice: row.counterPrice, status: row.status, expiresAt: row.expiresAt,
        decidedAt: row.decidedAt };
    }));
  },
});

export const respondToOffer = mutation({
  args: { listingGameId: v.string(), action: v.union(v.literal('accept'), v.literal('decline'), v.literal('counter')),
    counterPrice: v.optional(v.number()) },
  returns: v.union(v.null(), v.object({ price: v.number() })),
  handler: async (ctx, { listingGameId, action, counterPrice }) => {
    const seller = await requirePlayer(ctx);
    const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    const decision = await ctx.db.query('systemBuyerDecisions').withIndex('by_listingGameId', q => q.eq('listingGameId', listingGameId)).unique();
    if (!decision || decision.status !== 'offered' || decision.sellerId !== seller._id || !decision.price || !decision.expiresAt) {
      throw new Error('Aktif sistem teklifi bulunamadı.');
    }
    const now = Date.now();
    if (decision.expiresAt <= now) throw new Error('Sistem teklifinin süresi doldu.');
    if (action === 'decline') {
      await ctx.db.patch(decision._id, { status: 'declined', reason: 'Satıcı teklifi reddetti.', expiresAt: undefined });
      if (settings) await ctx.db.patch(settings._id, { reservedBudget: Math.max(0, settings.reservedBudget - decision.price),
        reservedCount: Math.max(0, settings.reservedCount - 1) });
      return null;
    }
    if (!settings?.enabled || !settings.offerEnabled) throw new Error('Sistem teklifi şu anda kapalı.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', decision.vehicleGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerType !== 'player' || listing.sellerId !== seller._id
      || listing.kind || listing.consignedById || listing.suspendedByBanAt || !vehicle || vehicle.ownerType !== 'player'
      || vehicle.ownerId !== seller._id || vehicle.deletionArchiveState || vehicle.rarity !== 'standard'
      || vehicle.availability?.hasUnrepairedDamage || seller.role !== 'player'
      || seller.banPermanent || (seller.bannedUntil ?? 0) > now
      || seller.username.trim().toLocaleLowerCase('tr-TR') === 'admin_tk') {
      throw new Error('İlan veya araç artık sistem alımına uygun değil.');
    }
    assertListingMatchesVehicle(listing, vehicle);
    const pendingOffer = await ctx.db.query('offers').withIndex('by_listing_status', q =>
      q.eq('listingGameId', listing.gameId).eq('status', 'pending')).first();
    const pendingTrade = await ctx.db.query('tradeOffers').withIndex('by_listing_status', q =>
      q.eq('listingGameId', listing.gameId).eq('status', 'pending')).first();
    const counteredOffer = await ctx.db.query('offers').withIndex('by_listing_status', q =>
      q.eq('listingGameId', listing.gameId).eq('status', 'countered')).first();
    const counteredTrade = await ctx.db.query('tradeOffers').withIndex('by_listing_status', q =>
      q.eq('listingGameId', listing.gameId).eq('status', 'countered')).first();
    if (pendingOffer || pendingTrade || counteredOffer || counteredTrade) {
      throw new Error('Oyuncudan gelen aktif teklif sonuçlanmadan sistem teklifi kabul edilemez.');
    }
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    const safePrice = systemBuyoutPrice(vehicle.marketValue, condition,
      systemSourceAcquisitionPrice(vehicle.ownershipHistory), purchaseMarketPercent(vehicle.marketValue, settings));
    if ((condition?.damagedParts?.length ?? 0) > 0 || decision.price > safePrice) throw new Error('Araç durumu değişti; sistem teklifi artık geçerli değil.');
    let agreedPrice = decision.price;
    if (action === 'counter') {
      if (!Number.isSafeInteger(counterPrice) || counterPrice === undefined
        || counterPrice <= decision.price || counterPrice > listing.price) {
        throw new Error('Karşı teklif, sistem teklifinden yüksek ve ilan fiyatından fazla olmamalıdır.');
      }
      const dayKey = istanbulDay(now);
      const spentToday = settings.dayKey === dayKey ? settings.spentToday : 0;
      const withinBudget = withinDailyBudget(settings.dailyBudget,
        spentToday + settings.reservedBudget - decision.price + counterPrice);
      if (counterPrice > safePrice || !withinBudget) {
        await ctx.db.patch(decision._id, { status: 'declined', counterPrice, counteredAt: now, decidedAt: now,
          reason: counterPrice > safePrice ? 'Satıcının karşı teklifi güvenli alım sınırını aştı.'
            : 'Satıcının karşı teklifi günlük bütçeye sığmadı.', expiresAt: undefined });
        await ctx.db.patch(settings._id, { reservedBudget: Math.max(0, settings.reservedBudget - decision.price),
          reservedCount: Math.max(0, settings.reservedCount - 1) });
        return null;
      }
      agreedPrice = counterPrice;
      await ctx.db.patch(decision._id, { counterPrice, counteredAt: now, decidedAt: now });
    }
    await buy(ctx, listing, vehicle, seller, agreedPrice, now, decision);
    const dayKey = istanbulDay(now);
    await ctx.db.patch(settings._id, { reservedBudget: Math.max(0, settings.reservedBudget - decision.price),
      reservedCount: Math.max(0, settings.reservedCount - 1), dayKey,
      boughtToday: (settings.dayKey === dayKey ? settings.boughtToday : 0) + 1,
      spentToday: (settings.dayKey === dayKey ? settings.spentToday : 0) + agreedPrice });
    return { price: agreedPrice };
  },
});

export const expireOffers = internalMutation({
  args: {}, returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db.query('systemBuyerDecisions').withIndex('by_status_expiresAt', q =>
      q.eq('status', 'offered').lte('expiresAt', now)).take(20);
    if (!due.length) return 0;
    const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    let released = 0;
    for (const offer of due) {
      await ctx.db.patch(offer._id, { status: 'expired', reason: 'Teklifin 24 saatlik süresi doldu.', expiresAt: undefined });
      released += offer.price ?? 0;
    }
    if (settings) await ctx.db.patch(settings._id, { reservedBudget: Math.max(0, settings.reservedBudget - released),
      reservedCount: Math.max(0, settings.reservedCount - due.length) });
    return due.length;
  },
});

