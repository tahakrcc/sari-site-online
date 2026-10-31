import { mutation, internalMutation } from './functions';
import { v, type Infer } from 'convex/values';
import { query, type MutationCtx } from './_generated/server';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import schema from './schema';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { recordAdminAction, requireAdmin } from './lib/admin';
import { requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { settleSale } from './lib/trade';
import { createSystemListingFromModel } from './lib/systemGeneration';
import { setListingStatus } from './lib/aggregations';
import { toClientListing } from './lib/mappers';
import { clientListingValidator } from './lib/clientValidators';
import { notify } from './lib/notify';
import { synthesizeCondition } from './lib/inspection';
import { vehiclePartIds } from '../shared/vehicleParts';
import { assertAmount } from './lib/validate';
import { negotiationChoices } from '../shared/emergencyNegotiation';

export const settingsValidator = v.object({
  enabled: v.boolean(), minIntervalMinutes: v.number(), maxIntervalMinutes: v.number(),
  dailyMaximum: v.number(), minDiscountPercent: v.number(), maxDiscountPercent: v.number(),
  declarationAccuracyPercent: v.number(), minValue: v.number(), maxValue: v.number(),
  brand: v.string(), category: v.string(), durationMinutes: v.number(), notifyPlayers: v.boolean(),
  startTime: v.optional(v.string()), endTime: v.optional(v.string()),
  modelId: v.optional(v.id('vehicleCatalog')),
});
const settingsResultValidator = settingsValidator.extend({
  nextRunAt: v.number(),
  dayKey: v.string(),
  generatedToday: v.number(),
  lastResult: v.optional(v.string()),
});
export const defaults = {
  enabled: false, minIntervalMinutes: 90, maxIntervalMinutes: 180, dailyMaximum: 4,
  minDiscountPercent: 8, maxDiscountPercent: 25, declarationAccuracyPercent: 70,
  minValue: 1, maxValue: 5_000_000, brand: '', category: '', durationMinutes: 3, notifyPlayers: false,
  startTime: '', endTime: '',
};
export const conditionValidator = v.object({
  enginePercent: v.number(), transmissionPercent: v.number(), bodyPercent: v.number(), overallPercent: v.number(),
  localPaintedParts: v.optional(v.array(v.string())),
  paintedParts: v.array(v.string()), replacedParts: v.array(v.string()),
  damageRecord: v.number(), airbagStatus: v.union(v.literal('original'), v.literal('repaired'), v.literal('deployed')),
  mileageVerified: v.boolean(),
});
const declarationValidator = v.object({
  bodyParts: v.record(v.string(), v.string()), damageRecordClaim: v.number(), airbagClaim: v.string(), description: v.string(),
});
function range(n: number, min: number, max: number, label: string) {
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label}: ${min}–${max} arasında olmalıdır.`);
}
function text(value: string, label: string, max = 2000) {
  if (!value.trim() || value.length > max) throw new Error(`${label} boş olamaz ve en fazla ${max} karakter olabilir.`);
}
function validateSettings(s: Infer<typeof settingsValidator>) {
  range(s.minIntervalMinutes, 1, 10080, 'Minimum aralık');
  range(s.maxIntervalMinutes, s.minIntervalMinutes, 10080, 'Maksimum aralık');
  range(s.dailyMaximum, 0, 100, 'Günlük maksimum');
  if (!Number.isInteger(s.dailyMaximum)) throw new Error('Günlük maksimum tam sayı olmalıdır.');
  range(s.minDiscountPercent, 0, 90, 'Minimum indirim');
  range(s.maxDiscountPercent, s.minDiscountPercent, 90, 'Maksimum indirim');
  range(s.declarationAccuracyPercent, 0, 100, 'Beyan doğruluğu');
  assertAmount(s.minValue); assertAmount(s.maxValue);
  if (s.minValue > s.maxValue) throw new Error('Minimum değer maksimum değerden büyük olamaz.');
  range(s.durationMinutes, 1, 1440, 'Yayın süresi');
  if (s.brand.length > 100 || s.category.length > 100) throw new Error('Araç filtresi çok uzun.');
  const startTime = s.startTime ?? '', endTime = s.endTime ?? '';
  if (Boolean(startTime) !== Boolean(endTime)) throw new Error('Yayın saati için başlangıç ve bitiş birlikte girilmelidir.');
  if (startTime && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) || startTime === endTime)) {
    throw new Error('Yayın saatleri HH:MM biçiminde ve birbirinden farklı olmalıdır.');
  }
}
const nextRun = (s: Infer<typeof settingsValidator>, now: number) => now + (s.minIntervalMinutes + Math.random() * (s.maxIntervalMinutes - s.minIntervalMinutes)) * 60_000;
// Türkiye oyun günü (UTC+3), sunucu/istemci saat diliminden bağımsız.
const dayKey = (now: number) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
function withinPublishingHours(now: number, startTime?: string, endTime?: string) {
  if (!startTime || !endTime) return true;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const local = new Date(now + 3 * 3600_000);
  const current = local.getUTCHours() * 60 + local.getUTCMinutes();
  const start = minutes(startTime), end = minutes(endTime);
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export const getSettings = query({
  args: {},
  returns: settingsResultValidator,
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('emergencySettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
    if (!row) return { ...defaults, nextRunAt: 0, generatedToday: 0, dayKey: '', lastResult: '' };
    return {
      enabled: row.enabled,
      minIntervalMinutes: row.minIntervalMinutes,
      maxIntervalMinutes: row.maxIntervalMinutes,
      dailyMaximum: row.dailyMaximum,
      minDiscountPercent: row.minDiscountPercent,
      maxDiscountPercent: row.maxDiscountPercent,
      declarationAccuracyPercent: row.declarationAccuracyPercent,
      minValue: row.minValue,
      maxValue: row.maxValue,
      brand: row.brand,
      category: row.category,
      durationMinutes: row.durationMinutes,
      notifyPlayers: row.notifyPlayers,
      startTime: row.startTime ?? '',
      endTime: row.endTime ?? '',
      modelId: row.modelId,
      nextRunAt: row.nextRunAt,
      dayKey: row.dayKey,
      generatedToday: row.generatedToday,
      lastResult: row.lastResult,
    };
  },
});
export const saveSettings = mutation({
  args: { settings: settingsValidator }, returns: v.null(),
  handler: async (ctx, { settings }) => {
    const admin = await requireAdmin(ctx); validateSettings(settings);
    if (settings.modelId) {
      const model = await ctx.db.get(settings.modelId);
      if (!model || !settings.brand || model.brand !== settings.brand || (settings.category && model.category !== settings.category)) {
        throw new Error('Seçilen model marka ve kategori filtresiyle eşleşmiyor.');
      }
    }
    const previous = await ctx.db.query('emergencySettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
    const now = Date.now();
    const values = { ...settings, startTime: settings.startTime ?? '', endTime: settings.endTime ?? '', nextRunAt: nextRun(settings, now) };
    if (previous) await ctx.db.patch(previous._id, values);
    else await ctx.db.insert('emergencySettings', { key: 'default', ...values, dayKey: dayKey(now), generatedToday: 0 });
    await recordAdminAction(ctx, admin, {
      action: 'emergency_settings_update',
      detail: `Otomatik üretim ${settings.enabled ? 'açık' : 'kapalı'} · günlük ${settings.dailyMaximum} · aralık ${settings.minIntervalMinutes}-${settings.maxIntervalMinutes} dk`,
    });
    return null;
  },
});

async function markEmergency(ctx: MutationCtx, listing: Doc<'listings'>, startsAt: number, endsAt: number, declaration: Infer<typeof declarationValidator>, notifications: boolean) {
  const active = startsAt <= Date.now();
  await ctx.db.patch(listing._id, { kind: 'emergency', emergencyState: active ? 'active' : 'scheduled', emergencyStartsAt: startsAt, emergencyEndsAt: endsAt, sellerDeclaration: declaration, inspectionShared: false, publishedAt: startsAt });
  if (!active) {
    await setListingStatus(ctx, listing._id, 'closed');
    await ctx.scheduler.runAt(startsAt, internal.emergencyListings.publish, { listingId: listing._id, notifications });
  } else if (notifications) await ctx.scheduler.runAfter(0, internal.emergencyListings.notifyBatch, { listingId: listing._id, cursor: null });
  await ctx.scheduler.runAt(endsAt, internal.emergencyListings.expire, { listingId: listing._id });
}
export const create = mutation({
  args: { modelId: v.id('vehicleCatalog'), year: v.number(), mileage: v.number(), price: v.number(), color: v.string(), declaration: declarationValidator, condition: conditionValidator, startsAt: v.number(), endsAt: v.number(), notifications: v.boolean() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();
    range(args.year, 1950, new Date(now).getUTCFullYear() + 2, 'Yıl');
    if (!Number.isInteger(args.year)) throw new Error('Yıl tam sayı olmalıdır.');
    range(args.mileage, 0, 5_000_000, 'Kilometre'); assertAmount(args.price); text(args.color, 'Renk', 50);
    range(args.startsAt, now - 5 * 60_000, now + 365 * 86400_000, 'Yayın başlangıcı');
    range(args.endsAt, Math.max(args.startsAt, now) + 1000, args.startsAt + 86400_000, 'Yayın bitişi');
    for (const n of [args.condition.enginePercent, args.condition.transmissionPercent, args.condition.bodyPercent, args.condition.overallPercent]) range(n, 0, 100, 'Kondisyon');
    range(args.condition.damageRecord, 0, 1e12, 'Hasar kaydı');
    range(args.declaration.damageRecordClaim, 0, 1e12, 'Beyan hasar kaydı'); text(args.declaration.description, 'Satıcı beyanı');
    if ((args.condition.localPaintedParts?.length ?? 0) > 20 || args.condition.paintedParts.length > 20 || args.condition.replacedParts.length > 20 || Object.keys(args.declaration.bodyParts).length > 20) throw new Error('En fazla 20 parça belirtilebilir.');
    if ([...(args.condition.localPaintedParts ?? []), ...args.condition.paintedParts, ...args.condition.replacedParts].some(p => !p.trim() || p.length > 60)) throw new Error('Parça adı geçersiz.');
    if (!['original', 'repaired', 'deployed', 'unknown'].includes(args.declaration.airbagClaim)) throw new Error('Airbag beyanı geçersiz.');
    if (Object.entries(args.declaration.bodyParts).some(([key, value]) => key.length > 60 || !['original', 'painted', 'replaced', 'local_paint', 'damaged', 'unknown'].includes(value))) throw new Error('Parça beyanı geçersiz.');
    const model = await ctx.db.get(args.modelId);
    if (!model) throw new Error('Katalog modeli bulunamadı.');
    const ids = await createSystemListingFromModel(ctx, model, now, args.year);
    const listing = (await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', ids.listingGameId)).unique())!;
    const vehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', ids.vehicleGameId)).unique())!;
    const condition = (await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', ids.vehicleGameId)).unique())!;
    const marketValue = model.yearsData?.find(y => y.year === args.year)?.marketValue ?? model.baseMarketValue;
    assertAmount(marketValue, 'Katalog piyasa değeri');
    const usageLabel = `${args.mileage.toLocaleString('tr-TR')} km`;
    await ctx.db.patch(vehicle._id, { mileage: args.mileage, color: args.color, colorName: args.color, marketValue, lastSalePrice: args.price, usageLabel, ownershipHistory: vehicle.ownershipHistory.map(h => ({ ...h, acquiredPrice: args.price })) });
    await ctx.db.patch(listing._id, { mileage: args.mileage, color: args.color, price: args.price, usageLabel });
    await ctx.db.replace(condition._id, { vehicleGameId: ids.vehicleGameId, ...args.condition });
    await markEmergency(ctx, listing, args.startsAt, args.endsAt, args.declaration, args.notifications);
    await recordAdminAction(ctx, admin, {
      action: 'emergency_listing_create',
      amount: args.price,
      detail: `${model.brand} ${model.model} · ${ids.listingGameId} · ${args.startsAt}-${args.endsAt}`,
    });
    return ids.listingGameId;
  },
});

export const active = query({
  args: {}, returns: v.array(clientListingValidator),
  handler: async ctx => {
    const now = Date.now();
    // Ana sayfa ve kısayol yalnızca önizleme gösterir; tam liste activePaged ile sayfalanır.
    const rows = await ctx.db.query('listings').withIndex('by_kind_status_emergencyEndsAt', q => q
      .eq('kind', 'emergency').eq('status', 'active').gt('emergencyEndsAt', now)).take(4);
    return Promise.all(rows.filter(row => (row.emergencyStartsAt ?? Infinity) <= now && (row.emergencyEndsAt ?? 0) > now && row.emergencyState === 'active').map(row => toClientListing(ctx, row)));
  },
});

export const activePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientListingValidator),
  handler: async (ctx, { paginationOpts }) => {
    const now = Date.now();
    const result = await ctx.db.query('listings').withIndex('by_kind_status_emergencyEndsAt', q => q
      .eq('kind', 'emergency').eq('status', 'active').gt('emergencyEndsAt', now))
      .paginate(paginationOpts);
    const page = await Promise.all(result.page.map(row => toClientListing(ctx, row)));
    return { ...result, page };
  },
});
export const actualCondition = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), schema.doc('vehicleConditions')),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.kind !== 'emergency' || listing.emergencyState !== 'sold') return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerId !== player._id) return null;
    return ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', listing.vehicleGameId)).unique();
  },
});
const negotiationValidator = v.union(v.null(), schema.doc('emergencyNegotiations'));
export const myNegotiation = query({
  args: { listingGameId: v.string() }, returns: negotiationValidator,
  handler: async (ctx, { listingGameId }) => {
    const buyer = await requirePlayer(ctx);
    return ctx.db.query('emergencyNegotiations')
      .withIndex('by_listing_buyer', q => q.eq('listingGameId', listingGameId).eq('buyerId', buyer._id)).unique();
  },
});
export const negotiate = mutation({
  args: { listingGameId: v.string(), risk: v.union(v.literal('modest'), v.literal('bold'), v.literal('five'), v.literal('ten'), v.literal('fifteen')) },
  returns: schema.doc('emergencyNegotiations'),
  handler: async (ctx, { listingGameId, risk }) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'emergencyNegotiation', 5, 60_000);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    const now = Date.now();
    if (!listing || listing.kind !== 'emergency' || listing.status !== 'active' || listing.emergencyState !== 'active'
      || now < (listing.emergencyStartsAt ?? Infinity) || now >= (listing.emergencyEndsAt ?? 0)) {
      throw new Error('Fırsat ilanı artık aktif değil.');
    }
    const existing = await ctx.db.query('emergencyNegotiations')
      .withIndex('by_listing_buyer', q => q.eq('listingGameId', listingGameId).eq('buyerId', buyer._id)).unique();
    if (existing) throw new Error('Bu fırsatta tek pazarlık hakkını kullandın.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'system' || vehicle.ownerId !== listing.sellerId) throw new Error('Araç artık satışta değil.');
    const choice = negotiationChoices[risk];
    if (risk === 'modest' || risk === 'bold') {
      // Installed clients only understand an immediate yes/no result. Keep their
      // response contract until an app release moves them to the new choices.
      const discountedPrice = Math.round(listing.price * (1 - choice.percent / 100));
      const accepted = discountedPrice >= Math.ceil(vehicle.marketValue * 0.65) && Math.random() < choice.chance;
      const id = await ctx.db.insert('emergencyNegotiations', {
        listingGameId, buyerId: buyer._id, requestedDiscountPercent: choice.percent,
        accepted, price: accepted ? discountedPrice : listing.price, createdAt: now,
      });
      return (await ctx.db.get(id))!;
    }
    // Never start a negotiation that might finish after this listing expires.
    if (now + (choice.maxSeconds + 1) * 1000 >= (listing.emergencyEndsAt ?? 0)) {
      throw new Error('Pazarlık için ilanda yeterli süre kalmadı.');
    }
    const delaySeconds = choice.minSeconds + Math.floor(Math.random() * (choice.maxSeconds - choice.minSeconds + 1));
    const resolvesAt = now + delaySeconds * 1000;
    const id = await ctx.db.insert('emergencyNegotiations', {
      listingGameId, buyerId: buyer._id, requestedDiscountPercent: choice.percent,
      accepted: false, price: listing.price, status: 'pending', resolvesAt, createdAt: now,
    });
    await ctx.scheduler.runAt(resolvesAt, internal.emergencyListings.resolveNegotiation, { negotiationId: id });
    return (await ctx.db.get(id))!;
  },
});
export const resolveNegotiation = internalMutation({
  args: { negotiationId: v.id('emergencyNegotiations') }, returns: v.null(),
  handler: async (ctx, { negotiationId }) => {
    const negotiation = await ctx.db.get(negotiationId);
    if (!negotiation || negotiation.status !== 'pending') return null;
    const now = Date.now();
    if (now < (negotiation.resolvesAt ?? Infinity)) return null;
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', negotiation.listingGameId)).unique();
    const vehicle = listing ? await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique() : null;
    if (!listing || listing.kind !== 'emergency' || listing.status !== 'active' || listing.emergencyState !== 'active'
      || now < (listing.emergencyStartsAt ?? Infinity) || now >= (listing.emergencyEndsAt ?? 0)
      || !vehicle || vehicle.ownerType !== 'system' || vehicle.ownerId !== listing.sellerId) {
      await ctx.db.patch(negotiationId, { status: 'unavailable', accepted: false, resolvedAt: now });
      return null;
    }
    const choice = Object.values(negotiationChoices).find(item => item.percent === negotiation.requestedDiscountPercent);
    const discountedPrice = Math.round(listing.price * (1 - negotiation.requestedDiscountPercent / 100));
    const accepted = Boolean(choice && discountedPrice >= Math.ceil(vehicle.marketValue * 0.65)
      && discountedPrice < listing.price && Math.random() < choice.chance);
    await ctx.db.patch(negotiationId, {
      status: accepted ? 'accepted' : 'rejected', accepted,
      price: accepted ? discountedPrice : listing.price, resolvedAt: now,
    });
    return null;
  },
});
export const purchaseNegotiated = mutation({
  args: { listingGameId: v.string() }, returns: v.object({ vehicleGameId: v.string(), price: v.number() }),
  handler: async (ctx, { listingGameId }) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'purchaseNegotiated', 30, 60_000);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    const negotiation = await ctx.db.query('emergencyNegotiations')
      .withIndex('by_listing_buyer', q => q.eq('listingGameId', listingGameId).eq('buyerId', buyer._id)).unique();
    if (!listing || !negotiation?.accepted || (negotiation.status !== undefined && negotiation.status !== 'accepted')) throw new Error('Geçerli bir indirimli teklif bulunamadı.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    if (negotiation.price < Math.ceil(vehicle.marketValue * 0.65)) throw new Error('Pazarlık fiyatı artık geçerli değil.');
    await settleSale(ctx, { buyer, listing, vehicle, price: negotiation.price, source: 'listing' });
    return { vehicleGameId: vehicle.gameId, price: negotiation.price };
  },
});
export const publish = internalMutation({
  args: { listingId: v.id('listings'), notifications: v.boolean() }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.listingId);
    if (!row || row.emergencyState !== 'scheduled') return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'system' || vehicle.ownerId !== row.sellerId || vehicle.deletionArchiveState) {
      await ctx.db.patch(row._id, { emergencyState: 'expired' });
      return null;
    }
    const now = Date.now();
    if (now < row.emergencyStartsAt!) return null;
    if (now >= row.emergencyEndsAt!) { await ctx.db.patch(row._id, { emergencyState: 'expired' }); return null; }
    await ctx.db.patch(row._id, { emergencyState: 'active' });
    await setListingStatus(ctx, row._id, 'active');
    if (args.notifications) await ctx.scheduler.runAfter(0, internal.emergencyListings.notifyBatch, { listingId: row._id, cursor: null });
    return null;
  },
});
export const expire = internalMutation({
  args: { listingId: v.id('listings') }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.listingId);
    if (!row || row.kind !== 'emergency' || row.emergencyState === 'sold' || Date.now() < row.emergencyEndsAt!) return null;
    await ctx.db.patch(row._id, { emergencyState: 'expired' });
    await setListingStatus(ctx, row._id, 'closed');
    return null;
  },
});
const EXPIRED_BATCH_SIZE = 25;
const EXPIRY_SWEEP_GRACE_MS = 30_000;

async function closeExpiredBatch(ctx: MutationCtx, now: number) {
  const expired = await ctx.db.query('listings')
    .withIndex('by_kind_status_emergencyEndsAt', q => q
      .eq('kind', 'emergency').eq('status', 'active').lte('emergencyEndsAt', now - EXPIRY_SWEEP_GRACE_MS))
    .take(EXPIRED_BATCH_SIZE);
  for (const row of expired) {
    if (row.emergencyState !== 'sold') await ctx.db.patch(row._id, { emergencyState: 'expired' });
    await setListingStatus(ctx, row._id, 'closed');
  }
  if (expired.length === EXPIRED_BATCH_SIZE) {
    await ctx.scheduler.runAfter(0, internal.emergencyListings.sweepExpired, {});
  }
}

export const sweepExpired = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    await closeExpiredBatch(ctx, Date.now());
    return null;
  },
});

export const tick = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const now = Date.now();
    // Süresi dolan acil ilanları her tick'te (dakikada bir) kapat. Böylece aboneli
    // `active` sorgusu, veri değişimiyle reaktif olarak biten ilanı düşürür; sorguya
    // saat-argümanı geçip her istemcide eşzamanlı cache-miss (thundering herd)
    // yaratmaya gerek kalmaz. Üretim ayarlarından bağımsız çalışır (devre dışıyken
    // bile mevcut aktifler süresi dolunca kapanmalı).
    await closeExpiredBatch(ctx, now);
    const s = await ctx.db.query('emergencySettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
    if (!s?.enabled || now < s.nextRunAt) return null;
    // Saat sınırı yalnızca yeni otomatik ilanları etkiler; mevcut ilanlar kendi süresinde kapanır.
    if (!withinPublishingHours(now, s.startTime, s.endTime)) return null;
    const today = dayKey(now), count = s.dayKey === today ? s.generatedToday : 0;
    await ctx.db.patch(s._id, { nextRunAt: nextRun(s, now), dayKey: today, generatedToday: count });
    if (count >= s.dailyMaximum) { await ctx.db.patch(s._id, { lastResult: 'Günlük limite ulaşıldı.' }); return null; }
    const liveAuction = await ctx.db.query('auctions').withIndex('by_status_endsAt', q => q.eq('status', 'live')).first();
    const upcomingAuction = await ctx.db.query('auctions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled').lte('startsAt', now + (s.durationMinutes + 30) * 60_000)).first();
    if (liveAuction || upcomingAuction) {
      await ctx.db.patch(s._id, { nextRunAt: now + 30 * 60_000, lastResult: 'Açık artırmayla çakışmamak için ertelendi.' });
      return null;
    }
    // Katalog yönetimi küçük ve sınırlı; 1000 modelin üzeri için sayfalı havuz gerekir.
    const models = s.modelId
      ? [await ctx.db.get(s.modelId)].filter((model): model is NonNullable<typeof model> => model !== null)
      : s.brand
      ? await ctx.db.query('vehicleCatalog').withIndex('by_brand', q => q.eq('brand', s.brand)).take(1000)
      : await ctx.db.query('vehicleCatalog').take(1000);
    const choices = models.flatMap(model => {
      if (s.brand && model.brand !== s.brand) return [];
      if (s.category && model.category !== s.category) return [];
      const years = model.yearsData?.length ? model.yearsData : [{ year: new Date(now).getUTCFullYear(), marketValue: model.baseMarketValue }];
      return years.filter(y => Number.isFinite(y.marketValue) && y.marketValue >= s.minValue && y.marketValue <= s.maxValue).map(y => ({ model, ...y }));
    });
    if (!choices.length) { await ctx.db.patch(s._id, { lastResult: 'Filtreye uygun araç bulunamadı.' }); return null; }
    const selected = choices[Math.floor(Math.random() * choices.length)];
    const ids = await createSystemListingFromModel(ctx, selected.model, now, selected.year);
    const listing = (await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', ids.listingGameId)).unique())!;
    const vehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', ids.vehicleGameId)).unique())!;
    const price = Math.max(1, Math.round(selected.marketValue * (1 - (s.minDiscountPercent + Math.random() * (s.maxDiscountPercent - s.minDiscountPercent)) / 100)));
    await ctx.db.patch(listing._id, { price });
    await ctx.db.patch(vehicle._id, { marketValue: selected.marketValue, lastSalePrice: price, ownershipHistory: vehicle.ownershipHistory.map(h => ({ ...h, acquiredPrice: price })) });
    // Gizli rastgele tohum: herkese açık vehicleId üzerinden kondisyon hesaplanamaz.
    const stored = (await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', ids.vehicleGameId)).unique())!;
    const secretCondition = synthesizeCondition({ gameId: crypto.randomUUID(), rarity: vehicle.rarity, mileage: vehicle.mileage, category: vehicle.category });
    await ctx.db.replace(stored._id, { vehicleGameId: ids.vehicleGameId, ...secretCondition });
    const honest = Math.random() * 100 < s.declarationAccuracyPercent;
    const condition = (await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', ids.vehicleGameId)).unique())!;
    const declaration = honest
      ? { bodyParts: Object.fromEntries(vehiclePartIds(vehicle.category).map(part => [part, condition.replacedParts.includes(part) ? 'replaced' : condition.paintedParts.includes(part) ? 'painted' : 'original'])), damageRecordClaim: condition.damageRecord, airbagClaim: condition.airbagStatus, description: `Motor %${condition.enginePercent}, şanzıman %${condition.transmissionPercent}, gövde %${condition.bodyPercent}. Satıcı beyanıdır; doğruluğu garanti edilmez.` }
      : { bodyParts: {}, damageRecordClaim: condition.damageRecord === 0 ? 5000 : 0, airbagClaim: 'original', description: 'Motor ve şanzıman iyi durumda. Acil nakit ihtiyacı. Satıcı beyanıdır; doğruluğu garanti edilmez.' };
    await markEmergency(ctx, listing, now, now + s.durationMinutes * 60_000, declaration, s.notifyPlayers);
    await ctx.db.patch(s._id, { generatedToday: count + 1, lastResult: `Üretildi: ${ids.listingGameId}` });
    return null;
  },
});
export const notifyBatch = internalMutation({
  args: { listingId: v.id('listings'), cursor: v.union(v.string(), v.null()) }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.listingId);
    if (!row || row.status !== 'active' || row.kind !== 'emergency' || Date.now() >= row.emergencyEndsAt!) return null;
    const page = await ctx.db.query('players').paginate({ cursor: args.cursor, numItems: 20 });
    for (const player of page.page.filter(p => !p.deletionRequestedAt && p.accountStatus !== 'deleted' && !p.banPermanent && (p.bannedUntil ?? 0) <= Date.now())) await notify(ctx, { playerId: player._id, listingGameId: row.gameId, vehicleGameId: row.vehicleGameId, type: 'emergency_listing', title: 'Acil Satılık!', message: `${row.brand} ${row.model} · ${row.price.toLocaleString('tr-TR')} ₺. İlk başarılı satın alan aracı alır.` });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.emergencyListings.notifyBatch, { listingId: row._id, cursor: page.continueCursor });
    return null;
  },
});
