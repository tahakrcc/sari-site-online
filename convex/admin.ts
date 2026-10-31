import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { makeFunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import { recordAdminAction, requireAdmin } from './lib/admin';
import { assertAmount } from './lib/validate';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { adjustListingFavoriteCount, insertVehicleWithMetrics } from './lib/metrics';
import { synthesizeCondition } from './lib/inspection';
import { createAdminUploadIntent, consumeAdminImages } from './uploadSecurity';
import { createSystemListingFromModel } from './lib/systemGeneration';
import { buildListingSearchTokens } from '../shared/search';
import { enqueueListingReportCleanup } from './lib/listingReportCleanup';

const SYSTEM = { type: 'system' as const, id: 'system-market', name: 'Sistem Pazarı' };

// Sistem ilanlarının 3D fotoğrafları istemcide render edilir. Admin ekranı bu
// sorguyla yalnızca eksik galerileri alır; fotoğraf üretimi sunucuda taklit edilmez.
export const systemListingsMissingPhotos = query({
  args: { includeComplete: v.optional(v.boolean()) },
  returns: v.array(v.object({
    kind: v.literal('vehicle'),
    gameId: v.string(),
    vehicleGameId: v.string(),
    brand: v.string(),
    model: v.string(),
    color: v.string(),
    category: v.string(),
    model3d: v.optional(v.string()),
  })),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(100);
    const saleTargets = listings
      .filter((listing) => listing.sellerType === SYSTEM.type && (args.includeComplete || (listing.mediaStorageIds?.length ?? 0) !== 4))
      .map((listing) => ({
        kind: 'vehicle' as const,
        gameId: listing.gameId,
        vehicleGameId: listing.vehicleGameId,
        brand: listing.brand,
        model: listing.model,
        color: listing.color,
        category: listing.category ?? 'automobile',
        model3d: listing.model3d,
      }));
    return saleTargets;
  },
});

export const generateSystemPhotoUploadUrl = mutation({
  args: { gameId: v.string() },
  returns: v.object({ uploadUrl: v.string(), token: v.string() }),
  handler: async (ctx, args) => {
    return createAdminUploadIntent(ctx, 'system_listing_photo', args.gameId);
  },
});

export const setSystemListingPhotos = mutation({
  args: { gameId: v.string(), mediaStorageIds: v.array(v.id('_storage')) },
  returns: v.number(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (args.mediaStorageIds.length !== 4) throw new Error('Sistem ilanında tam 4 fotoğraf olmalıdır.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerType !== SYSTEM.type) throw new Error('Aktif sistem ilanı bulunamadı.');
    await consumeAdminImages(ctx, admin._id, 'system_listing_photo', args.gameId, args.mediaStorageIds);
    const previousIds = listing.mediaStorageIds ?? [];
    await ctx.db.patch(listing._id, { mediaStorageIds: args.mediaStorageIds, mediaCount: args.mediaStorageIds.length });
    for (const storageId of previousIds) {
      if (!args.mediaStorageIds.includes(storageId)) await ctx.storage.delete(storageId);
    }
    return args.mediaStorageIds.length;
  },
});
const vehicleDraft = v.object({
  brand: v.string(),
  model: v.string(),
  trim: v.string(),
  year: v.number(),
  mileage: v.number(),
  color: v.string(),
  colorName: v.string(),
  fuel: v.string(),
  transmission: v.string(),
  bodyType: v.string(),
  model3d: v.optional(v.string()),
  mediaStorageIds: v.optional(v.array(v.id('_storage'))),
  motorPower: v.number(),
  engineVolume: v.number(),
  traction: v.string(),
  marketValue: v.number(),
  salePrice: v.number(),
  rarity: v.union(v.literal('standard'), v.literal('special'), v.literal('rare'), v.literal('unique')),
  specialName: v.optional(v.string()),
  editionSize: v.optional(v.number()),
  publishAsListing: v.boolean(),
  tkTokenPrice: v.optional(v.number()),
  tkRequiredSeals: v.optional(v.number()),
  tkTokenListed: v.optional(v.boolean()),
  condition: v.optional(v.object({
    enginePercent: v.number(),
    transmissionPercent: v.number(),
    bodyPercent: v.number(),
    paintedParts: v.array(v.string()),
    replacedParts: v.array(v.string()),
    damageRecord: v.number(),
    airbagStatus: v.string(),
    mileageVerified: v.boolean(),
    overallPercent: v.number(),
  })),
});

const cleanText = (value: string, label: string, maxLength = 50) => {
  const cleaned = value.trim().slice(0, maxLength);
  if (!cleaned) throw new Error(`${label} boş olamaz.`);
  return cleaned;
};

const assertPercent = (value: number, label: string) => {
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error(`${label} 0–100 arasında olmalıdır.`);
};

function makeCollectionKey(brand: string, model: string, specialName: string) {
  return `${brand}-${model}-${specialName}`
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function makeVehicleId(ctx: any) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const id = `SSO-${token.slice(0, 4)}-${token.slice(4, 8)}`;
    const existing = await ctx.db.query('vehicles').withIndex('by_gameId', (q: any) => q.eq('gameId', id)).unique();
    if (!existing) return id;
  }
  throw new Error('Benzersiz araç kimliği üretilemedi.');
}

// Admin: sistem pazarına yeni araç üretir (opsiyonel ilan veya açık artırma ile).
export const createSystemVehicle = mutation({
  args: { draft: vehicleDraft },
  returns: v.object({ vehicleId: v.string(), listingId: v.optional(v.string()) }),
  handler: async (ctx, { draft }) => {
    await requireAdmin(ctx);
    const brand = cleanText(draft.brand, 'Marka');
    const model = cleanText(draft.model, 'Model');
    const trim = cleanText(draft.trim, 'Paket');
    if (!Number.isInteger(draft.year) || draft.year < 1950 || draft.year > new Date().getFullYear() + 2) throw new Error('Model yılı geçersiz.');
    if (!Number.isFinite(draft.mileage) || draft.mileage < 0 || draft.mileage > 5_000_000) throw new Error('Kilometre geçersiz.');
    if (!Number.isFinite(draft.motorPower) || draft.motorPower <= 0 || draft.motorPower > 5_000) throw new Error('Motor gücü geçersiz.');
    if (draft.fuel !== 'Elektrik' && (!Number.isFinite(draft.engineVolume) || draft.engineVolume <= 0 || draft.engineVolume > 20_000)) throw new Error('Motor hacmi geçersiz.');
    if (!['Benzin', 'Dizel', 'Hibrit', 'Elektrik'].includes(draft.fuel)) throw new Error('Yakıt türü geçersiz.');
    if (!['Otomatik', 'Manuel'].includes(draft.transmission)) throw new Error('Vites türü geçersiz.');
    assertAmount(draft.marketValue, 'Piyasa değeri');
    assertAmount(draft.salePrice, 'Satış fiyatı');
    if ((draft.mediaStorageIds?.length ?? 0) > 4 || new Set(draft.mediaStorageIds ?? []).size !== (draft.mediaStorageIds?.length ?? 0)) {
      throw new Error('Sistem aracı için en fazla 4 benzersiz katalog fotoğrafı kullanılabilir.');
    }
    if (draft.mediaStorageIds?.length) {
      const model3d = draft.model3d?.trim();
      if (!model3d) throw new Error('Katalog fotoğrafı kullanmak için 3D model seçilmelidir.');
      const catalogs = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', (q) => q.eq('model3d', model3d)).take(20);
      const allowed = new Set(catalogs.flatMap((row) => row.photos ?? []));
      if (draft.mediaStorageIds.some((storageId) => !allowed.has(storageId))) throw new Error('Fotoğraflardan biri doğrulanmış katalog varlığı değildir.');
    }
    if (draft.condition) {
      assertPercent(draft.condition.enginePercent, 'Motor kondisyonu');
      assertPercent(draft.condition.transmissionPercent, 'Şanzıman kondisyonu');
      assertPercent(draft.condition.bodyPercent, 'Gövde kondisyonu');
      assertPercent(draft.condition.overallPercent, 'Genel kondisyon');
      if (!Number.isFinite(draft.condition.damageRecord) || draft.condition.damageRecord < 0) throw new Error('Hasar kaydı geçersiz.');
      if (draft.condition.paintedParts.length > 20 || draft.condition.replacedParts.length > 20) throw new Error('Parça listesi çok uzun.');
    }

    const rarity = draft.rarity;
    const specialName: string | undefined = draft.specialName?.trim() || undefined;
    if ((rarity === 'rare' || rarity === 'unique') && !specialName) throw new Error('Nadir ve tekil araçlarda özel isim zorunludur.');
    if (specialName && specialName.length > 40) throw new Error('Özel araç adı en fazla 40 karakter olabilir.');
    if (rarity === 'rare' && (!Number.isInteger(draft.editionSize) || (draft.editionSize ?? 0) < 2 || (draft.editionSize ?? 0) > 999)) throw new Error('Limitli üretim adedi 2–999 arasında olmalıdır.');
    if (draft.tkTokenPrice !== undefined) {
      if (!Number.isSafeInteger(draft.tkTokenPrice) || draft.tkTokenPrice < 1 || draft.tkTokenPrice > 100_000) throw new Error('Jeton fiyatı 1–100.000 arasında olmalıdır.');
      if (!['rare', 'unique'].includes(rarity)) throw new Error('Jeton mağazasına yalnızca nadir veya tekil araç eklenebilir.');
      if (draft.publishAsListing) throw new Error('Jetonluk araç aynı anda TL ilanında yayınlanamaz.');
    }
    if (draft.tkRequiredSeals !== undefined && (!Number.isSafeInteger(draft.tkRequiredSeals) || draft.tkRequiredSeals < 0 || draft.tkRequiredSeals > 100)) throw new Error('Mühür koşulu geçersiz.');
    if (draft.tkRequiredSeals && !draft.tkTokenPrice) throw new Error('Mühür koşulu için jeton fiyatı gereklidir.');
    if (draft.tkTokenListed && !draft.tkTokenPrice) throw new Error('Jeton mağazası yayını için fiyat gereklidir.');
    if (draft.tkTokenListed && (!draft.model3d?.trim() || !draft.mediaStorageIds?.length)) throw new Error('Yayınlamak için 3D model ve katalog fotoğrafı gereklidir.');

    const collectionKey = rarity === 'rare' || rarity === 'unique' ? makeCollectionKey(brand, model, specialName ?? '') : undefined;
    const collectionVehicles = collectionKey
      ? await ctx.db.query('vehicles').withIndex('by_collectionKey', (q) => q.eq('collectionKey', collectionKey)).take(1_000)
      : [];
    if (rarity === 'unique' && collectionVehicles.length > 0) throw new Error('Bu tekil koleksiyon aracı daha önce üretildi.');

    const editionSize = rarity === 'unique' ? 1 : rarity === 'rare' ? Math.min(999, Math.max(2, Number(draft.editionSize) || 25)) : undefined;
    if (rarity === 'rare' && collectionVehicles.some((vh) => vh.editionSize !== editionSize)) throw new Error('Bu koleksiyonun limitli üretim adedi değiştirilemez.');
    const used = new Set(collectionVehicles.map((vh) => vh.editionNumber).filter((n): n is number => Boolean(n)));
    const editionNumber = editionSize ? Array.from({ length: editionSize }, (_, i) => i + 1).find((n) => !used.has(n)) : undefined;
    if (editionSize && !editionNumber) throw new Error('Bu limitli koleksiyondaki tüm araçlar üretilmiş.');

    const vehicleId = await makeVehicleId(ctx);
    const now = Date.now();
    const category = draft.fuel === 'Elektrik' ? 'electric' : draft.bodyType === 'SUV' || draft.bodyType === 'Pickup' ? 'suv' : 'automobile';
    const categoryLabel = draft.fuel === 'Elektrik' ? 'Elektrikli Araçlar' : draft.bodyType === 'SUV' || draft.bodyType === 'Pickup' ? 'Arazi, SUV & Pickup' : 'Otomobil';

    await insertVehicleWithMetrics(ctx, {
      gameId: vehicleId,
      brand,
      model,
      trim,
      year: Number(draft.year),
      mileage: Number(draft.mileage),
      color: draft.color,
      colorName: draft.colorName ?? '',
      fuel: draft.fuel,
      transmission: draft.transmission,
      marketValue: Number(draft.marketValue),
      lastSalePrice: Number(draft.salePrice),
      tkTokenPrice: draft.tkTokenPrice,
      tkRequiredSeals: draft.tkRequiredSeals,
      tkTokenListed: draft.tkTokenPrice !== undefined ? Boolean(draft.tkTokenListed) : undefined,
      rarity,
      specialName,
      collectionKey,
      editionNumber,
      editionSize,
      serialNumber: editionNumber ? (rarity === 'unique' ? '#001' : `#${String(editionNumber).padStart(3, '0')}/${String(editionSize).padStart(3, '0')}`) : undefined,
      category,
      categoryLabel,
      bodyType: draft.bodyType,
      model3d: draft.model3d?.trim() || undefined,
      acquisitionPhotoStorageId: draft.tkTokenPrice !== undefined ? draft.mediaStorageIds?.[0] : undefined,
      usageLabel: `${Number(draft.mileage).toLocaleString('tr-TR')} km`,
      specifications: [
        { group: 'Motor ve Performans', label: 'Motor gücü', value: `${draft.motorPower} hp` },
        { group: 'Motor ve Performans', label: 'Motor hacmi', value: draft.fuel === 'Elektrik' ? 'Elektrikli motor' : `${draft.engineVolume} cc` },
        { group: 'Motor ve Performans', label: 'Çekiş', value: draft.traction },
      ],
      ownerType: SYSTEM.type,
      ownerId: SYSTEM.id,
      ownerName: SYSTEM.name,
      ownershipHistory: [{ id: `own-${vehicleId}`, ownerType: SYSTEM.type, ownerId: SYSTEM.id, ownerName: SYSTEM.name, acquiredAt: now, acquiredPrice: Number(draft.salePrice) }],
      createdAt: now,
    });

    // Gerçek durum kaydı ekspertiz ve ilan beyanı için her araçta bulunur.
    // Admin özel bir durum vermediyse araç kimliği ve kilometreden tutarlı üretilir.
    const condition = draft.condition ?? synthesizeCondition({ gameId: vehicleId, rarity, mileage: Number(draft.mileage) });
    await ctx.db.insert('vehicleConditions', {
      vehicleGameId: vehicleId,
      enginePercent: condition.enginePercent,
      transmissionPercent: condition.transmissionPercent,
      bodyPercent: condition.bodyPercent,
      paintedParts: condition.paintedParts,
      replacedParts: condition.replacedParts,
      damageRecord: condition.damageRecord,
      airbagStatus: condition.airbagStatus,
      mileageVerified: condition.mileageVerified,
      overallPercent: condition.overallPercent,
    });

    let listingId: string | undefined;
    if (draft.publishAsListing) {
      listingId = `system-${vehicleId.toLocaleLowerCase('tr-TR')}`;
      await ctx.db.insert('listings', {
        gameId: listingId,
        vehicleGameId: vehicleId,
        brand,
        model,
        trim,
        year: Number(draft.year),
        mileage: Number(draft.mileage),
        price: Number(draft.salePrice),
        location: 'Sistem Pazarı',
        sellerType: SYSTEM.type,
        sellerId: SYSTEM.id,
        sellerName: SYSTEM.name,
        sellerRating: 5,
        status: 'active',
        featured: rarity !== 'standard',
        fuel: draft.fuel,
        transmission: draft.transmission,
        color: draft.color,
        category,
        categoryLabel,
        bodyType: draft.bodyType,
        model3d: draft.model3d?.trim() || undefined,
        mediaStorageIds: draft.mediaStorageIds && draft.mediaStorageIds.length > 0 ? draft.mediaStorageIds : undefined,
        mediaCount: draft.mediaStorageIds?.length || undefined,
        usageLabel: `${Number(draft.mileage).toLocaleString('tr-TR')} km`,
        rarity,
        specialName,
        postedAtLabel: 'Şimdi',
        publishedAt: now,
        searchTokens: buildListingSearchTokens([
          listingId, vehicleId, brand, model, trim, Number(draft.year), Number(draft.mileage),
          draft.fuel, draft.transmission, draft.color, categoryLabel, draft.bodyType,
          'Sistem Pazarı', SYSTEM.name, specialName,
        ]),
      });
      await incrementMarketCount(ctx, brand, model, 1, category, 'system');
    }

    return { vehicleId, listingId };
  },
});

const tokenVehicleAdminValidator = v.object({ gameId: v.string(), name: v.string(), price: v.number(), requiredSeals: v.number(), listed: v.boolean(), sold: v.boolean() });

export const tokenVehiclesPaged = query({
  args: { listed: v.boolean(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(tokenVehicleAdminValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query('vehicles')
      .withIndex('by_tkTokenListed_price', q => q.eq('tkTokenListed', args.listed).gt('tkTokenPrice', 0))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(row => ({
      gameId: row.gameId, name: `${row.brand} ${row.model} ${row.specialName ?? ''}`.trim(),
      price: row.tkTokenPrice!, requiredSeals: row.tkRequiredSeals ?? 0,
      listed: !!row.tkTokenListed, sold: !!row.tkTokenPurchasedAt,
    })) };
  },
});

export const tokenFeatureStatus = query({
  args: {}, returns: v.boolean(),
  handler: async ctx => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('tkFeatureSettings').withIndex('by_key', q => q.eq('key', 'tk-token')).unique();
    return row?.enabled ?? false;
  },
});

export const tokenShopStats = query({
  args: { refreshKey: v.optional(v.number()) }, returns: v.object({ sales: v.number(), spentTokens: v.number() }),
  handler: async (ctx, args) => {
    void args.refreshKey;
    await requireAdmin(ctx);
    const stats = await ctx.db.query('tkShopStats').withIndex('by_key', q => q.eq('key', 'tk-shop')).unique();
    return { sales: stats?.sales ?? 0, spentTokens: stats?.spentTokens ?? 0 };
  },
});

export const tokenShopSales = query({
  args: {},
  returns: v.array(v.object({ vehicleGameId: v.string(), vehicleName: v.string(), playerName: v.string(),
    serialNumber: v.optional(v.string()), price: v.number(), purchasedAt: v.number() })),
  handler: async ctx => {
    await requireAdmin(ctx);
    const sales = await ctx.db.query('tkShopSales').withIndex('by_purchasedAt').order('desc').take(50);
    return Promise.all(sales.map(async sale => {
      const [vehicle, player] = await Promise.all([
        ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', sale.vehicleGameId)).unique(),
        ctx.db.get(sale.playerId),
      ]);
      return { vehicleGameId: sale.vehicleGameId,
        vehicleName: vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.specialName ?? ''}`.trim() : sale.vehicleGameId,
        playerName: player?.displayName ?? 'Silinmiş oyuncu', serialNumber: sale.serialNumber,
        price: sale.price, purchasedAt: sale.purchasedAt };
    }));
  },
});

export const setTokenFeatureStatus = mutation({
  args: { enabled: v.boolean() }, returns: v.null(),
  handler: async (ctx, { enabled }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('tkFeatureSettings').withIndex('by_key', q => q.eq('key', 'tk-token')).unique();
    if (row) await ctx.db.patch(row._id, { enabled, updatedAt: Date.now() });
    else await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled, updatedAt: Date.now() });
    return null;
  },
});

export const setTokenVehicleListed = mutation({
  args: { gameId: v.string(), listed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', args.gameId)).unique();
    if (!vehicle || !vehicle.tkTokenPrice) throw new Error('Jetonluk araç bulunamadı.');
    if (vehicle.tkTokenPurchasedAt || vehicle.ownerType !== 'system') throw new Error('Satılmış araç tekrar yayınlanamaz.');
    if (args.listed) {
      if (!vehicle.model3d || !vehicle.acquisitionPhotoStorageId) throw new Error('Model ve fotoğraf olmadan yayınlanamaz.');
      const listing = await ctx.db.query('listings').withIndex('by_vehicle_status', q => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first();
      if (listing) throw new Error('Aktif TL ilanı olan araç jeton mağazasına alınamaz.');
    }
    await ctx.db.patch(vehicle._id, { tkTokenListed: args.listed });
    return null;
  },
});

// Admin moderasyon: herhangi bir satış ilanını kaldırır.
export const forceRemoveListing = mutation({
  args: { gameId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (l && l.status === 'active') {
      await setListingStatus(ctx, l._id, 'closed');
      await rejectActiveOffers(ctx, l.gameId);
    }
    // Şikâyet sayısı sınırsız büyüyebileceği için ana moderasyon transaction'ı
    // yalnız kalıcı işi kuyruğa alır; 75'lik cursor partileri ayrı ilerler.
    await enqueueListingReportCleanup(ctx, args.gameId);
    return null;
  },
});

const PURGE_CHILD_BATCH = 10;

// Sistem ilanı temizliği tek, sınırsız bir transaction yerine küçük ve tekrar
// çalıştırılabilir partiler halinde ilerler. Başlangıç anından sonra oluşturulan
// ilanlara dokunulmaz; böylece eşzamanlı ikmal işi sonsuz bir silme döngüsü yaratmaz.
export const purgeSystemListings = mutation({
  args: {},
  returns: v.object({ started: v.boolean() }),
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    const cutoffAt = Date.now();
    await recordAdminAction(ctx, admin, { action: 'purge_system_listings', detail: `Partili temizlik başlatıldı: ${cutoffAt}` });
    await ctx.scheduler.runAfter(0, internal.admin.purgeSystemListingsBatch, { cutoffAt, deletedListings: 0 });
    return { started: true };
  },
});

export const purgeSystemListingsBatch = internalMutation({
  args: { cutoffAt: v.number(), deletedListings: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_sellerType_publishedAt', (q) => q.eq('sellerType', 'system').lte('publishedAt', args.cutoffAt))
      .first();
    if (!listing) return null;

    const gameId = listing.gameId;
    const [offers, favorites, alerts, stats, reports] = await Promise.all([
      ctx.db.query('offers').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).take(PURGE_CHILD_BATCH),
      ctx.db.query('favorites').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).take(PURGE_CHILD_BATCH),
      ctx.db.query('priceAlerts').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).take(PURGE_CHILD_BATCH),
      ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).take(PURGE_CHILD_BATCH),
      ctx.db.query('reports').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).take(PURGE_CHILD_BATCH),
    ]);
    const children = [...offers, ...favorites, ...alerts, ...stats, ...reports];
    for (const favorite of favorites) await adjustListingFavoriteCount(ctx, favorite.listingGameId, -1);
    for (const child of children) await ctx.db.delete(child._id);

    const childBatchMayRemain = [offers, favorites, alerts, stats, reports]
      .some((rows) => rows.length === PURGE_CHILD_BATCH);
    if (!childBatchMayRemain) await ctx.db.delete(listing._id);
    await ctx.scheduler.runAfter(0, internal.admin.purgeSystemListingsBatch, {
      cutoffAt: args.cutoffAt,
      deletedListings: args.deletedListings + (childBatchMayRemain ? 0 : 1),
    });
    return null;
  },
});

// --- Rastgele ilan üreteci (admin) -------------------------------------------

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

// Azami tek seferde üretilecek toplam ilan (sunucu koruması).
const MAX_GENERATE = 200;


const bulkJobResult = v.object({
  jobId: v.id('systemGenerationJobs'),
  status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
  reused: v.boolean(),
});

const bulkJobStatus = v.object({
  jobId: v.id('systemGenerationJobs'),
  status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
  targetPerYear: v.number(),
  batchSize: v.number(),
  processed: v.number(),
  created: v.number(),
  skipped: v.number(),
  currentBrand: v.union(v.string(), v.null()),
  currentModel: v.union(v.string(), v.null()),
  currentYear: v.union(v.number(), v.null()),
  createdAt: v.number(),
  updatedAt: v.number(),
  completedAt: v.union(v.number(), v.null()),
});

// Güvenli toplu üretim giriş noktası. İstemci yalnızca işi başlatır; üretim,
// cursor tabanlı küçük internal mutation batch'leri halinde devam eder.
export const generateBulkAction = mutation({
  args: {
    idempotencyKey: v.string(),
    targetPerYear: v.optional(v.number()),
    batchSize: v.optional(v.number()),
  },
  returns: bulkJobResult,
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const idempotencyKey = args.idempotencyKey.trim();
    if (!idempotencyKey || idempotencyKey.length > 80) throw new Error('Geçerli bir işlem anahtarı gereklidir.');
    const targetPerYear = Math.floor(args.targetPerYear ?? 3);
    const batchSize = Math.floor(args.batchSize ?? 20);
    if (targetPerYear < 1 || targetPerYear > 5) throw new Error('Yıl başına hedef 1–5 arasında olmalıdır.');
    if (batchSize < 1 || batchSize > 25) throw new Error('Batch büyüklüğü 1–25 arasında olmalıdır.');

    const previous = await ctx.db
      .query('systemGenerationJobs')
      .withIndex('by_idempotencyKey', (q) => q.eq('idempotencyKey', idempotencyKey))
      .unique();
    if (previous) return { jobId: previous._id, status: previous.status, reused: true };

    const queued = await ctx.db.query('systemGenerationJobs').withIndex('by_status', (q) => q.eq('status', 'queued')).first();
    const running = queued
      ? null
      : await ctx.db.query('systemGenerationJobs').withIndex('by_status', (q) => q.eq('status', 'running')).first();
    const active = queued ?? running;
    if (active) return { jobId: active._id, status: active.status, reused: true };

    const now = Date.now();
    const jobId = await ctx.db.insert('systemGenerationJobs', {
      idempotencyKey,
      requestedBy: admin._id,
      requestedByName: admin.displayName,
      status: 'queued',
      targetPerYear,
      batchSize,
      yearIndex: 0,
      slotIndex: 0,
      processed: 0,
      created: 0,
      skipped: 0,
      createdAt: now,
      updatedAt: now,
    });
    await recordAdminAction(ctx, admin, {
      action: 'start_system_generation',
      detail: `job=${jobId}; targetPerYear=${targetPerYear}; batchSize=${batchSize}`,
    });
    await ctx.scheduler.runAfter(0, internal.admin.processBulkGenerationBatch, { jobId });
    return { jobId, status: 'queued' as const, reused: false };
  },
});

export const bulkGenerationStatus = query({
  args: { jobId: v.optional(v.id('systemGenerationJobs')) },
  returns: v.union(bulkJobStatus, v.null()),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = args.jobId
      ? await ctx.db.get(args.jobId)
      : await ctx.db.query('systemGenerationJobs').withIndex('by_createdAt').order('desc').first();
    if (!job) return null;
    return {
      jobId: job._id,
      status: job.status,
      targetPerYear: job.targetPerYear,
      batchSize: job.batchSize,
      processed: job.processed,
      created: job.created,
      skipped: job.skipped,
      currentBrand: job.currentBrand ?? null,
      currentModel: job.currentModel ?? null,
      currentYear: job.currentYear ?? null,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      completedAt: job.completedAt ?? null,
    };
  },
});

export const resumeBulkGeneration = mutation({
  args: { jobId: v.id('systemGenerationJobs') },
  returns: v.object({ scheduled: v.boolean() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed') return { scheduled: false };
    await ctx.scheduler.runAfter(0, internal.admin.processBulkGenerationBatch, { jobId: job._id });
    return { scheduled: true };
  },
});

export const processBulkGenerationBatch = internalMutation({
  args: { jobId: v.id('systemGenerationJobs') },
  returns: v.object({ completed: v.boolean(), created: v.number(), processed: v.number() }),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed') {
      return { completed: true, created: job?.created ?? 0, processed: job?.processed ?? 0 };
    }

    let catalogCursor = job.catalogCursor;
    let currentCatalogId = job.currentCatalogId;
    let yearIndex = job.yearIndex;
    let slotIndex = job.slotIndex;
    let processed = job.processed;
    let created = job.created;
    let skipped = job.skipped;
    let remaining = job.batchSize;
    let completed = false;
    let currentBrand = job.currentBrand;
    let currentModel = job.currentModel;
    let currentYear = job.currentYear;
    let stepsRemaining = job.batchSize * 2;

    while (remaining > 0 && stepsRemaining > 0) {
      stepsRemaining -= 1;
      let model = currentCatalogId ? await ctx.db.get(currentCatalogId) : null;
      if (!model) {
        const page = await ctx.db
          .query('vehicleCatalog')
          .withIndex('by_createdAt')
          .order('asc')
          .paginate({ numItems: 1, cursor: catalogCursor ?? null });
        model = page.page[0] ?? null;
        catalogCursor = page.continueCursor;
        if (!model) {
          completed = page.isDone;
          break;
        }
        currentCatalogId = model._id;
        yearIndex = 0;
        slotIndex = 0;
      }

      const years = model.yearsData ?? [];
      if (yearIndex >= years.length) {
        currentCatalogId = undefined;
        currentBrand = undefined;
        currentModel = undefined;
        currentYear = undefined;
        continue;
      }

      const year = years[yearIndex].year;
      currentBrand = model.brand;
      currentModel = model.model;
      currentYear = year;
      const slotKey = `${model._id}:${year}:${slotIndex}`;
      const existing = await ctx.db
        .query('systemGenerationSlots')
        .withIndex('by_slotKey', (q) => q.eq('slotKey', slotKey))
        .unique();
      if (existing) {
        skipped += 1;
      } else {
        const generated = await createSystemListingFromModel(
          ctx,
          model,
          Date.now(),
          year,
          yearIndex * job.targetPerYear + slotIndex,
        );
        await ctx.db.insert('systemGenerationSlots', {
          slotKey,
          catalogId: model._id,
          year,
          slot: slotIndex,
          vehicleGameId: generated.vehicleGameId,
          listingGameId: generated.listingGameId,
          createdAt: Date.now(),
        });
        created += 1;
      }
      processed += 1;
      remaining -= 1;
      slotIndex += 1;
      if (slotIndex >= job.targetPerYear) {
        slotIndex = 0;
        yearIndex += 1;
      }
    }

    const now = Date.now();
    if (completed) {
      await ctx.db.patch(job._id, {
        status: 'completed',
        catalogCursor,
        currentCatalogId: undefined,
        yearIndex,
        slotIndex,
        processed,
        created,
        skipped,
        currentBrand: undefined,
        currentModel: undefined,
        currentYear: undefined,
        updatedAt: now,
        completedAt: now,
      });
      const admin = await ctx.db.get(job.requestedBy);
      if (admin) {
        await recordAdminAction(ctx, admin, {
          action: 'complete_system_generation',
          detail: `job=${job._id}; created=${created}; skipped=${skipped}; processed=${processed}`,
        });
      }
    } else {
      await ctx.db.patch(job._id, {
        status: 'running',
        catalogCursor,
        currentCatalogId,
        yearIndex,
        slotIndex,
        processed,
        created,
        skipped,
        currentBrand,
        currentModel,
        currentYear,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.admin.processBulkGenerationBatch, { jobId: job._id });
    }
    return { completed, created, processed };
  },
});

export const generateRandom = mutation({
  args: {
    kind: v.literal('vehicle-sale'),
    idempotencyKey: v.string(),
    batchSize: v.optional(v.number()),
    // Toplam rastgele üretim: markalar katalogdan rastgele seçilir.
    count: v.optional(v.number()),
    // Marka başına üretim: her marka için ayrı adet; o markanın modellerinden rastgele seçilir.
    perBrand: v.optional(v.array(v.object({ brand: v.string(), count: v.number() }))),
    // Model başına üretim: katalog kaydı için kesin adet. Marka adetleriyle birlikte kullanılabilir.
    perModel: v.optional(v.array(v.object({ catalogId: v.id('vehicleCatalog'), count: v.number() }))),
  },
  returns: v.object({ jobId: v.id('randomListingGenerationJobs'), total: v.number(), status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('cancelled')), reused: v.boolean(), kind: v.literal('vehicle-sale') }),
  handler: async (ctx, { kind, idempotencyKey: rawIdempotencyKey, batchSize: rawBatchSize, count, perBrand, perModel }) => {
    const admin = await requireAdmin(ctx);
    const idempotencyKey = rawIdempotencyKey.trim();
    if (!idempotencyKey || idempotencyKey.length > 80) throw new Error('Geçerli bir işlem anahtarı gereklidir.');
    const batchSize = Math.floor(rawBatchSize ?? 10);
    if (batchSize < 1 || batchSize > 15) throw new Error('Batch büyüklüğü 1–15 arasında olmalıdır.');
    const previous = await ctx.db.query('randomListingGenerationJobs')
      .withIndex('by_idempotencyKey', q => q.eq('idempotencyKey', idempotencyKey)).unique();
    if (previous) return { jobId: previous._id, total: previous.items.length, status: previous.status, reused: true, kind };
    if (count !== undefined && (perBrand !== undefined || perModel !== undefined)) {
      throw new Error('Toplam adet ile marka/model dağılımı aynı anda kullanılamaz.');
    }

    // Üretilecek model listesini kur. Her yol kesin bir üst sınıra sahiptir;
    // katalog büyüse de tek mutation en fazla MAX_GENERATE ilan üretir.
    const queue: { model: Doc<'vehicleCatalog'>, year?: number, photoSequence: number }[] = [];
    const photoOccurrences = new Map<string, number>();
    const photoStarts = new Map<string, number>();
    const enqueue = (model: Doc<'vehicleCatalog'>) => {
      const key = String(model._id);
      const occurrence = photoOccurrences.get(key) ?? 0;
      const photoCount = model.photos?.length ?? 0;
      if (!photoStarts.has(key)) photoStarts.set(key, photoCount > 1 ? Math.floor(Math.random() * photoCount) : 0);
      queue.push({ model, photoSequence: (photoStarts.get(key) ?? 0) + occurrence });
      photoOccurrences.set(key, occurrence + 1);
    };
    let requestedTotal = 0;

    if (perBrand !== undefined) {
      if (perBrand.length < 1 || perBrand.length > 50) throw new Error('1–50 marka seçilmelidir.');
      const seenBrands = new Set<string>();
      for (const entry of perBrand) {
        const brand = cleanText(entry.brand, 'Marka');
        if (seenBrands.has(brand)) throw new Error(`Aynı marka birden fazla kez gönderilemez: ${brand}`);
        seenBrands.add(brand);
        if (!Number.isInteger(entry.count) || entry.count < 1 || entry.count > MAX_GENERATE) {
          throw new Error(`Marka adedi 1–${MAX_GENERATE} arasında tam sayı olmalıdır.`);
        }
        requestedTotal += entry.count;
        if (requestedTotal > MAX_GENERATE) throw new Error(`Tek işlemde en fazla ${MAX_GENERATE} ilan üretilebilir.`);

        const models = await ctx.db
          .query('vehicleCatalog')
          .withIndex('by_brand', (q) => q.eq('brand', brand))
          .take(MAX_GENERATE);
        if (models.length === 0) throw new Error(`Katalogda marka bulunamadı: ${brand}`);
        for (let i = 0; i < entry.count; i += 1) enqueue(pick(models));
      }
    }

    if (perModel !== undefined) {
      if (perModel.length < 1 || perModel.length > MAX_GENERATE) throw new Error(`1–${MAX_GENERATE} model seçilmelidir.`);
      const seenModels = new Set<string>();
      for (const entry of perModel) {
        const key = String(entry.catalogId);
        if (seenModels.has(key)) throw new Error('Aynı model birden fazla kez gönderilemez.');
        seenModels.add(key);
        if (!Number.isInteger(entry.count) || entry.count < 1 || entry.count > MAX_GENERATE) {
          throw new Error(`Model adedi 1–${MAX_GENERATE} arasında tam sayı olmalıdır.`);
        }
        requestedTotal += entry.count;
        if (requestedTotal > MAX_GENERATE) throw new Error(`Tek işlemde en fazla ${MAX_GENERATE} ilan üretilebilir.`);
        const model = await ctx.db.get(entry.catalogId);
        if (!model) throw new Error('Seçilen katalog modeli bulunamadı.');
        for (let i = 0; i < entry.count; i += 1) enqueue(model);
      }
    }

    if (perBrand === undefined && perModel === undefined) {
      if (!Number.isInteger(count) || (count ?? 0) < 1 || (count ?? 0) > MAX_GENERATE) {
        throw new Error(`Adet 1–${MAX_GENERATE} arasında tam sayı olmalıdır.`);
      }
      const requestedCount = count as number;
      const catalog = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').take(MAX_GENERATE);
      if (catalog.length === 0) throw new Error('Önce admin panelinden katalog modeli ekleyin (Marka / Model & 3D).');
      for (let i = 0; i < requestedCount; i += 1) enqueue(pick(catalog));
    }
    if (queue.length === 0) throw new Error('Üretilecek ilan yok. Adet girin veya markalardan en az birini seçin.');

    const now = Date.now();
    const items = queue.slice(0, MAX_GENERATE).map(item => ({ catalogId: item.model._id, photoSequence: item.photoSequence }));
    const jobId = await ctx.db.insert('randomListingGenerationJobs', {
      idempotencyKey,
      requestedBy: admin._id,
      requestedByName: admin.displayName,
      status: 'queued',
      items,
      cursor: 0,
      batchSize,
      created: 0,
      failed: 0,
      createdAt: now,
      updatedAt: now,
    });
    await recordAdminAction(ctx, admin, { action: 'start_random_listing_generation', detail: `job=${jobId}; total=${items.length}; batchSize=${batchSize}` });
    await ctx.scheduler.runAfter(0, internal.admin.processRandomGenerationBatch, { jobId });
    return { jobId, total: items.length, status: 'queued' as const, reused: false, kind };
  },
});

const randomGenerationStatusValidator = v.object({
  jobId: v.id('randomListingGenerationJobs'),
  status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('cancelled')),
  total: v.number(),
  created: v.number(),
  failed: v.number(),
  lastError: v.union(v.string(), v.null()),
  cursor: v.number(),
  createdAt: v.number(),
  updatedAt: v.number(),
  completedAt: v.union(v.number(), v.null()),
});

export const randomGenerationStatus = query({
  args: { jobId: v.optional(v.id('randomListingGenerationJobs')) },
  returns: v.union(randomGenerationStatusValidator, v.null()),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = args.jobId
      ? await ctx.db.get(args.jobId)
      : await ctx.db.query('randomListingGenerationJobs').withIndex('by_createdAt').order('desc').first();
    if (!job) return null;
    return {
      jobId: job._id,
      status: job.status,
      total: job.items.length,
      created: job.created,
      failed: job.failed ?? 0,
      lastError: job.lastError ?? null,
      cursor: job.cursor,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      completedAt: job.completedAt ?? null,
    };
  },
});

export const resumeRandomGeneration = mutation({
  args: { jobId: v.id('randomListingGenerationJobs') },
  returns: v.object({ scheduled: v.boolean() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'cancelled') return { scheduled: false };
    await ctx.scheduler.runAfter(0, internal.admin.processRandomGenerationBatch, { jobId: job._id });
    return { scheduled: true };
  },
});

export const cancelRandomGeneration = mutation({
  args: { jobId: v.id('randomListingGenerationJobs') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'cancelled') return null;
    await ctx.db.patch(job._id, { status: 'cancelled', updatedAt: Date.now(), completedAt: Date.now() });
    await recordAdminAction(ctx, admin, { action: 'cancel_random_listing_generation', detail: `job=${job._id}; created=${job.created}/${job.items.length}` });
    return null;
  },
});

export const processRandomGenerationBatch = internalMutation({
  args: { jobId: v.id('randomListingGenerationJobs') },
  returns: v.object({ completed: v.boolean(), created: v.number() }),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed' || job.status === 'cancelled') {
      return { completed: true, created: job?.created ?? 0 };
    }
    const end = Math.min(job.items.length, job.cursor + job.batchSize);
    let created = job.created;
    let failed = job.failed ?? 0;
    let lastError = job.lastError;
    for (let index = job.cursor; index < end; index += 1) {
      const item = job.items[index];
      try {
        await ctx.runMutation(
          makeFunctionReference<'mutation', { catalogId: Id<'vehicleCatalog'>; photoSequence: number }, null>('admin:createRandomGenerationItem'),
          { catalogId: item.catalogId, photoSequence: item.photoSequence },
        );
        created += 1;
      } catch (error) {
        failed += 1;
        lastError = error instanceof Error ? error.message.slice(0, 300) : 'İlan oluşturulamadı.';
      }
    }
    const completed = end >= job.items.length;
    const now = Date.now();
    await ctx.db.patch(job._id, {
      status: completed ? 'completed' : 'running',
      cursor: end,
      created,
      failed,
      ...(lastError ? { lastError } : {}),
      updatedAt: now,
      ...(completed ? { completedAt: now } : {}),
    });
    if (completed) {
      const admin = await ctx.db.get(job.requestedBy);
      if (admin) await recordAdminAction(ctx, admin, { action: 'complete_random_listing_generation', detail: `job=${job._id}; created=${created}; failed=${failed}; total=${job.items.length}` });
    } else {
      await ctx.scheduler.runAfter(0, internal.admin.processRandomGenerationBatch, { jobId: job._id });
    }
    return { completed, created };
  },
});

// Her ilan ayrı bir alt işlemde oluşturulur. Bir katalog kaydı bozuksa o ilan
// tamamen geri alınır; diğer ilanlar ve iş ilerlemesi etkilenmez.
export const createRandomGenerationItem = internalMutation({
  args: { catalogId: v.id('vehicleCatalog'), photoSequence: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const model = await ctx.db.get(args.catalogId);
    if (!model) throw new Error(`Katalog modeli silinmiş: ${args.catalogId}`);
    await createSystemListingFromModel(ctx, model, Date.now(), undefined, args.photoSequence);
    return null;
  },
});

export const updateCatalogYears = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), updated: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const marketData: Record<string, Record<string, number>> = require('../market_data.json');
    const page = await ctx.db.query('vehicleCatalog').paginate({ cursor: args.cursor ?? null, numItems: 50 });
    let updated = 0;

    for (const car of page.page) {
      const key = `${car.brand} ${car.model}`;
      if (marketData[key]) {
        const yearsData = [];
        for (const [yearStr, marketValue] of Object.entries(marketData[key])) {
          yearsData.push({ year: parseInt(yearStr, 10), marketValue });
        }
        await ctx.db.patch(car._id, { yearsData });
        updated++;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.admin.updateCatalogYears, { cursor: page.continueCursor });
    return { scanned: page.page.length, updated, isDone: page.isDone };
  }
});
