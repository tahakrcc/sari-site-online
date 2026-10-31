import { mutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, MutationCtx, QueryCtx } from './_generated/server';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { CATALOG_SEED } from './lib/catalogSeed';
import { catalogSearchText } from './lib/catalogSearch';
import { retainVersion } from './lib/vehicleModelRetention';
import { consumeAdminImages } from './uploadSecurity';

async function assertAdmin(ctx: MutationCtx | QueryCtx) {
  return requireAdmin(ctx);
}

const CATEGORIES = new Set(['automobile', 'suv', 'electric', 'motorcycle', 'marine', 'atv', 'utv', 'caravan', 'classic', 'commercial']);
const BODY_TYPES = new Set([
  'Sedan', 'Hatchback', 'SUV', 'Pickup', 'Coupe', 'Station', 'Station Wagon',
  'Elektrikli Sedan', 'Elektrikli SUV', 'Naked', 'Sport', 'Touring', 'Day Cruiser',
  'Motoryat', 'RIB', 'Arazi ATV', 'Sport UTV', 'İş UTV', 'Motokaravan', 'Çekme Karavan',
  'Motosiklet', 'Tekne', 'ATV', 'UTV', 'Karavan', 'Klasik', 'Ticari', 'Golf Arabası',
]);
const FUELS = new Set(['Benzin', 'Dizel', 'Hibrit', 'Elektrik']);
const TRANSMISSIONS = new Set(['Otomatik', 'Manuel']);
const normalizedKey = (brand: string, model: string) => `${brand.trim()}__${model.trim()}`.toLocaleLowerCase('tr-TR');
const normalizedSearch = (value: string) => value.trim().toLocaleLowerCase('tr-TR');
const catalogListItemValidator = v.object({
  id: v.id('vehicleCatalog'),
  brand: v.string(),
  model: v.string(),
  model3d: v.string(),
  category: v.string(),
  bodyType: v.string(),
  defaultFuel: v.string(),
  defaultTransmission: v.string(),
  baseMarketValue: v.number(),
  photos: v.array(v.object({ id: v.id('_storage'), url: v.union(v.string(), v.null()) })),
  createdAt: v.number(),
  updatedAt: v.optional(v.number()),
  modelUrl: v.union(v.string(), v.null()),
  originalSize: v.optional(v.number()),
  optimizedSize: v.optional(v.number()),
  optimization: v.optional(v.string()),
});
const catalogPhotoItemValidator = v.object({
  id: v.id('vehicleCatalog'),
  brand: v.string(),
  model: v.string(),
  model3d: v.string(),
  photoCount: v.number(),
});

// Yönetim filtreleri için yalnızca gerekli alanlar; fotoğraf ve 3D dosya okumaz.
export const listSelectionPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({
    id: v.id('vehicleCatalog'), brand: v.string(), model: v.string(), category: v.string(),
  })),
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const result = await ctx.db.query('vehicleCatalog').withIndex('by_brand_and_model').paginate(args.paginationOpts);
    return { ...result, page: result.page.map(row => ({ id: row._id, brand: row.brand, model: row.model, category: row.category })) };
  },
});

// Admin katalog listesi (marka+model+3D+temel özellikler). Katalog büyüdükçe
// istemci cursor ile devam eder; 501. model de ilk 500'ün arkasında kaybolmaz.
export const listPaged = query({
  args: { paginationOpts: paginationOptsValidator, search: v.optional(v.string()) },
  returns: paginationResultValidator(catalogListItemValidator),
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const search = args.search ? normalizedSearch(args.search) : '';
    const result = search
      ? await ctx.db
        .query('vehicleCatalog')
        .withSearchIndex('search_normalizedKey', (q) => q.search('normalizedKey', search))
        .paginate(args.paginationOpts)
      : await ctx.db
        .query('vehicleCatalog')
        .withIndex('by_brand_and_model')
        .paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (r) => {
        const modelFile = await ctx.db
          .query('vehicleModels')
          .withIndex('by_slug', (q) => q.eq('slug', r.model3d))
          .unique();
        return {
        id: r._id,
        brand: r.brand,
        model: r.model,
        model3d: r.model3d,
        category: r.category,
        bodyType: r.bodyType,
        defaultFuel: r.defaultFuel,
        defaultTransmission: r.defaultTransmission,
        baseMarketValue: r.baseMarketValue,
        photos: await Promise.all(
          (r.photos ?? []).map(async (id) => ({ id, url: await ctx.storage.getUrl(id) })),
        ),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        modelUrl: modelFile ? await ctx.storage.getUrl(modelFile.storageId) : null,
        originalSize: modelFile?.originalSize,
        optimizedSize: modelFile?.optimizedSize,
        optimization: modelFile?.optimization,
      };
      }),
    );
    return { ...result, page };
  },
});

// Eski 1.0.2 mobil admin ekranının toplu katalog sözleşmesi. Web admin artık
// `listPaged` kullanır; bu yüzey yetki kontrolünü ve eski 500 kayıt sınırını korur.
export const list = query({
  args: {},
  returns: v.array(catalogListItemValidator),
  handler: async (ctx) => {
    await assertAdmin(ctx);
    const [rows, modelFiles] = await Promise.all([
      ctx.db.query('vehicleCatalog').withIndex('by_brand_and_model').take(500),
      ctx.db.query('vehicleModels').withIndex('by_slug').take(500),
    ]);
    const filesBySlug = new Map(modelFiles.map((file) => [file.slug, file]));
    return Promise.all(rows.map(async (row) => {
      const modelFile = filesBySlug.get(row.model3d);
      return {
        id: row._id,
        brand: row.brand,
        model: row.model,
        model3d: row.model3d,
        category: row.category,
        bodyType: row.bodyType,
        defaultFuel: row.defaultFuel,
        defaultTransmission: row.defaultTransmission,
        baseMarketValue: row.baseMarketValue,
        photos: await Promise.all((row.photos ?? []).map(async (id) => ({ id, url: await ctx.storage.getUrl(id) }))),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        modelUrl: modelFile ? await ctx.storage.getUrl(modelFile.storageId) : null,
        originalSize: modelFile?.originalSize,
        optimizedSize: modelFile?.optimizedSize,
        optimization: modelFile?.optimization,
      };
    }));
  },
});

// Modele fotoğraf ekle (storage'a önce vehicleModels.adminGenerateUploadUrl ile yüklenir).
export const addPhoto = mutation({
  args: { id: v.id('vehicleCatalog'), storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, { id, storageId }) => {
    const admin = await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error('Katalog modeli bulunamadı.');
    if ((row.photos?.length ?? 0) >= 4) throw new Error('Bir katalog modelinde en fazla 4 fotoğraf olabilir.');
    if (row.photos?.includes(storageId)) throw new Error('Aynı fotoğraf iki kez eklenemez.');
    await consumeAdminImages(ctx, admin._id, 'catalog_photo', String(id), [storageId]);
    await ctx.db.patch(id, { photos: [...(row.photos ?? []), storageId] });
    await recordAdminAction(ctx, admin, { action: 'catalog_photo_add', detail: `${id} · ${row.brand} ${row.model}` });
    return null;
  },
});

export const removePhoto = mutation({
  args: { id: v.id('vehicleCatalog'), storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, { id, storageId }) => {
    const admin = await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) return null;
    await ctx.db.patch(id, { photos: (row.photos ?? []).filter((p) => p !== storageId) });
    await ctx.storage.delete(storageId).catch(() => {});
    await recordAdminAction(ctx, admin, { action: 'catalog_photo_remove', detail: `${id} · ${row.brand} ${row.model}` });
    return null;
  },
});

// Modelin fotoğraflarını toptan ayarla (uygulama 3D fotoğrafçısı 4 açıyı buraya yazar).
// Eski, artık kullanılmayan fotoğraflar silinir.
export const setPhotos = mutation({
  args: { id: v.id('vehicleCatalog'), storageIds: v.array(v.id('_storage')) },
  returns: v.null(),
  handler: async (ctx, { id, storageIds }) => {
    const admin = await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error('Model bulunamadı.');
    await consumeAdminImages(ctx, admin._id, 'catalog_photo', String(id), storageIds);
    for (const old of row.photos ?? []) {
      if (!storageIds.includes(old)) await ctx.storage.delete(old).catch(() => {});
    }
    await ctx.db.patch(id, { photos: storageIds });
    await recordAdminAction(ctx, admin, { action: 'catalog_photos_replace', detail: `${id} · ${row.brand} ${row.model} · ${storageIds.length} foto` });
    return null;
  },
});

// İçinde en az bir modelin fotoğrafı eksik olanları (uygulama fotoğrafçısı için) listeler.
export const listForPhotosPaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    onlyMissing: v.optional(v.boolean()),
    search: v.optional(v.string()),
  },
  returns: paginationResultValidator(catalogPhotoItemValidator),
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const search = args.search ? normalizedSearch(args.search) : '';
    const result = search
      ? await ctx.db
        .query('vehicleCatalog')
        .withSearchIndex('search_normalizedKey', (q) => q.search('normalizedKey', search))
        .paginate(args.paginationOpts)
      : await ctx.db
        .query('vehicleCatalog')
        .withIndex('by_brand_and_model')
        .paginate(args.paginationOpts);
    const page = result.page
      .filter((r) => (args.onlyMissing ? (r.photos?.length ?? 0) === 0 : true))
      .map((r) => ({
        id: r._id,
        brand: r.brand,
        model: r.model,
        model3d: r.model3d,
        photoCount: r.photos?.length ?? 0,
      }));
    return { ...result, page };
  },
});

export const listForPhotos = query({
  args: { onlyMissing: v.optional(v.boolean()) },
  returns: v.array(catalogPhotoItemValidator),
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const rows = await ctx.db.query('vehicleCatalog').withIndex('by_brand_and_model').take(500);
    return rows
      .filter((row) => (args.onlyMissing ? (row.photos?.length ?? 0) === 0 : true))
      .map((row) => ({
        id: row._id,
        brand: row.brand,
        model: row.model,
        model3d: row.model3d,
        photoCount: row.photos?.length ?? 0,
      }));
  },
});

// Marka+model ekle/güncelle (3D slug'ı önce vehicleModels'e yüklenmiş olmalı).
export const addModel = mutation({
  args: {
    id: v.optional(v.id('vehicleCatalog')),
    brand: v.string(),
    model: v.string(),
    model3d: v.string(),
    category: v.string(),
    bodyType: v.string(),
    defaultFuel: v.string(),
    defaultTransmission: v.string(),
    baseMarketValue: v.number(),
  },
  returns: v.id('vehicleCatalog'),
  handler: async (ctx, args) => {
    const admin = await assertAdmin(ctx);
    const brand = args.brand.trim();
    const model = args.model.trim();
    const model3d = args.model3d.trim().toLowerCase();
    if (!brand || !model) throw new Error('Marka ve model zorunlu.');
    if (!model3d) throw new Error('Önce 3D model yükle (slug boş).');
    if (!CATEGORIES.has(args.category)) throw new Error('Geçersiz araç kategorisi.');
    if (!BODY_TYPES.has(args.bodyType)) throw new Error('Geçersiz kasa tipi.');
    if (!FUELS.has(args.defaultFuel)) throw new Error('Geçersiz yakıt tipi.');
    if (!TRANSMISSIONS.has(args.defaultTransmission)) throw new Error('Geçersiz vites tipi.');
    if (!Number.isFinite(args.baseMarketValue) || args.baseMarketValue < 1_000 || args.baseMarketValue > 1_000_000_000) throw new Error('Baz piyasa değeri geçersiz.');
    const modelFile = await ctx.db.query('vehicleModels').withIndex('by_slug', (q) => q.eq('slug', model3d)).unique();
    if (!modelFile) throw new Error('Bu slug için kayıtlı ve optimize edilmiş 3D model bulunamadı.');
    const key = normalizedKey(brand, model);
    const indexedDuplicate = await ctx.db.query('vehicleCatalog').withIndex('by_normalizedKey', (q) => q.eq('normalizedKey', key)).unique();
    const legacyDuplicate = indexedDuplicate
      ? null
      : await ctx.db
        .query('vehicleCatalog')
        .withIndex('by_brand_and_model', (q) => q.eq('brand', brand).eq('model', model))
        .unique();
    const duplicate = indexedDuplicate ?? legacyDuplicate ?? null;
    if (duplicate && duplicate._id !== args.id) throw new Error('Bu marka/model katalogda zaten kayıtlı.');
    const existing = args.id ? await ctx.db.get(args.id) : duplicate;
    if (existing && existing.model3d !== model3d) {
      const albumEntries = await Promise.all(['road-expansion', 'road-v2'].map(volumeId =>
        ctx.db.query('vehicleAlbumEntries')
          .withIndex('by_volumeId_and_modelKey', q => q.eq('volumeId', volumeId as 'road-expansion' | 'road-v2').eq('modelKey', existing.model3d))
          .first()));
      if (albumEntries.some(Boolean)) throw new Error('Albümde kazanılmış modelin 3D anahtarı değiştirilemez.');
    }
    const fields = {
      brand,
      model,
      model3d,
      category: args.category,
      bodyType: args.bodyType,
      defaultFuel: args.defaultFuel,
      defaultTransmission: args.defaultTransmission,
      baseMarketValue: args.baseMarketValue,
      normalizedKey: key,
      searchText: catalogSearchText(brand, model),
      updatedAt: Date.now(),
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      await recordAdminAction(ctx, admin, { action: 'catalog_model_update', detail: `${brand} ${model} · ${model3d}` });
      return existing._id;
    }
    const id = await ctx.db.insert('vehicleCatalog', { ...fields, albumVolume: 'road-v2', createdAt: Date.now() });
    await recordAdminAction(ctx, admin, { action: 'catalog_model_create', detail: `${brand} ${model} · ${model3d}` });
    return id;
  },
});

export const removeModel = mutation({
  args: { id: v.id('vehicleCatalog') },
  returns: v.object({ removed: v.boolean(), modelFileRemoved: v.boolean() }),
  handler: async (ctx, { id }) => {
    const admin = await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) return { removed: false, modelFileRemoved: false };
    const albumEntries = await Promise.all(['road-expansion', 'road-v2'].map(volumeId =>
      ctx.db.query('vehicleAlbumEntries')
        .withIndex('by_volumeId_and_modelKey', q => q.eq('volumeId', volumeId as 'road-expansion' | 'road-v2').eq('modelKey', row.model3d))
        .first()));
    if (albumEntries.some(Boolean)) throw new Error('Albümde kazanılmış model katalogdan silinemez.');
    for (const photo of row.photos ?? []) await ctx.storage.delete(photo).catch(() => undefined);
    await ctx.db.delete(id);
    const otherCatalogUse = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', (q) => q.eq('model3d', row.model3d)).first();
    const vehicleUse = await ctx.db.query('vehicles').withIndex('by_model3d', (q) => q.eq('model3d', row.model3d)).first();
    const listingUse = await ctx.db.query('listings').withIndex('by_model3d', (q) => q.eq('model3d', row.model3d)).first();
    if (!otherCatalogUse && !vehicleUse && !listingUse) {
      const modelFile = await ctx.db.query('vehicleModels').withIndex('by_slug', (q) => q.eq('slug', row.model3d)).unique();
      if (modelFile) {
        // Quiz sessions/packs can still reference this immutable storage ID.
        await retainVersion(ctx, modelFile);
        await ctx.db.delete(modelFile._id);
        // Binding removed; physical file retained for old sessions.
      }
    }
    await recordAdminAction(ctx, admin, { action: 'catalog_model_remove', detail: `${row.brand} ${row.model} · 3D dosyası korundu` });
    return { removed: true, modelFileRemoved: false };
  },
});

// Mevcut statik katalogu vehicleCatalog tablosuna aktarır.
// Idempotent: aynı marka+model varsa atlanır. 3D'leri zaten vehicleModels'te kayıtlı.
export const importDefaults = mutation({
  args: {},
  returns: v.object({ added: v.number(), total: v.number() }),
  handler: async (ctx) => {
    const admin = await assertAdmin(ctx);
    let added = 0;
    for (const s of CATALOG_SEED) {
      const existing = await ctx.db
        .query('vehicleCatalog')
        .withIndex('by_brand_and_model', (q) => q.eq('brand', s.brand).eq('model', s.model))
        .unique();
      if (existing) continue;
      await ctx.db.insert('vehicleCatalog', {
        brand: s.brand,
        model: s.model,
        normalizedKey: normalizedKey(s.brand, s.model),
        searchText: catalogSearchText(s.brand, s.model),
        model3d: s.model3d,
        category: s.category,
        bodyType: s.bodyType,
        defaultFuel: s.defaultFuel,
        defaultTransmission: s.defaultTransmission,
        baseMarketValue: s.baseMarketValue,
        createdAt: Date.now(),
      });
      added += 1;
    }
    await recordAdminAction(ctx, admin, { action: 'catalog_defaults_import', amount: added, detail: `${added} yeni model` });
    return { added, total: CATALOG_SEED.length };
  },
});
