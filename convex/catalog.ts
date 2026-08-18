import { v } from 'convex/values';
import { mutation, query, MutationCtx } from './_generated/server';
import { requirePlayer } from './lib/players';
import { CATALOG_SEED } from './lib/catalogSeed';

async function assertAdmin(ctx: MutationCtx) {
  const player = await requirePlayer(ctx);
  if (player.role !== 'admin') throw new Error('Yalnızca admin.');
}

// Admin katalog listesi (marka+model+3D+temel özellikler).
export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('vehicleCatalog').collect();
    const sorted = rows.sort((a, b) => a.brand.localeCompare(b.brand, 'tr') || a.model.localeCompare(b.model, 'tr'));
    return Promise.all(
      sorted.map(async (r) => ({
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
      })),
    );
  },
});

// Modele fotoğraf ekle (storage'a önce vehicleModels.adminGenerateUploadUrl ile yüklenir).
export const addPhoto = mutation({
  args: { id: v.id('vehicleCatalog'), storageId: v.id('_storage') },
  handler: async (ctx, { id, storageId }) => {
    await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error('Katalog modeli bulunamadı.');
    await ctx.db.patch(id, { photos: [...(row.photos ?? []), storageId] });
  },
});

export const removePhoto = mutation({
  args: { id: v.id('vehicleCatalog'), storageId: v.id('_storage') },
  handler: async (ctx, { id, storageId }) => {
    await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) return;
    await ctx.db.patch(id, { photos: (row.photos ?? []).filter((p) => p !== storageId) });
    await ctx.storage.delete(storageId).catch(() => {});
  },
});

// Modelin fotoğraflarını toptan ayarla (uygulama 3D fotoğrafçısı 4 açıyı buraya yazar).
// Eski, artık kullanılmayan fotoğraflar silinir.
export const setPhotos = mutation({
  args: { id: v.id('vehicleCatalog'), storageIds: v.array(v.id('_storage')) },
  handler: async (ctx, { id, storageIds }) => {
    await assertAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error('Model bulunamadı.');
    for (const old of row.photos ?? []) {
      if (!storageIds.includes(old)) await ctx.storage.delete(old).catch(() => {});
    }
    await ctx.db.patch(id, { photos: storageIds });
  },
});

// İçinde en az bir modelin fotoğrafı eksik olanları (uygulama fotoğrafçısı için) listeler.
export const listForPhotos = query({
  args: { onlyMissing: v.optional(v.boolean()) },
  handler: async (ctx, { onlyMissing }) => {
    const rows = await ctx.db.query('vehicleCatalog').collect();
    return rows
      .filter((r) => (onlyMissing ? (r.photos?.length ?? 0) === 0 : true))
      .map((r) => ({ id: r._id, brand: r.brand, model: r.model, model3d: r.model3d, photoCount: r.photos?.length ?? 0 }));
  },
});

// Marka+model ekle/güncelle (3D slug'ı önce vehicleModels'e yüklenmiş olmalı).
export const addModel = mutation({
  args: {
    brand: v.string(),
    model: v.string(),
    model3d: v.string(),
    category: v.string(),
    bodyType: v.string(),
    defaultFuel: v.string(),
    defaultTransmission: v.string(),
    baseMarketValue: v.number(),
  },
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const brand = args.brand.trim();
    const model = args.model.trim();
    const model3d = args.model3d.trim().toLowerCase();
    if (!brand || !model) throw new Error('Marka ve model zorunlu.');
    if (!model3d) throw new Error('Önce 3D model yükle (slug boş).');
    const existing = (
      await ctx.db.query('vehicleCatalog').withIndex('by_brand', (q) => q.eq('brand', brand)).collect()
    ).find((r) => r.model === model);
    const fields = {
      model3d,
      category: args.category,
      bodyType: args.bodyType,
      defaultFuel: args.defaultFuel,
      defaultTransmission: args.defaultTransmission,
      baseMarketValue: args.baseMarketValue,
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }
    return ctx.db.insert('vehicleCatalog', { brand, model, ...fields, createdAt: Date.now() });
  },
});

export const removeModel = mutation({
  args: { id: v.id('vehicleCatalog') },
  handler: async (ctx, { id }) => {
    await assertAdmin(ctx);
    await ctx.db.delete(id);
  },
});

// Mevcut statik katalogu (data/catalog'un 48 modeli) vehicleCatalog tablosuna aktarır.
// Idempotent: aynı marka+model varsa atlanır. 3D'leri zaten vehicleModels'te kayıtlı.
export const importDefaults = mutation({
  args: {},
  handler: async (ctx) => {
    await assertAdmin(ctx);
    const existing = await ctx.db.query('vehicleCatalog').collect();
    const have = new Set(existing.map((r) => `${r.brand}__${r.model}`));
    let added = 0;
    for (const s of CATALOG_SEED) {
      if (have.has(`${s.brand}__${s.model}`)) continue;
      await ctx.db.insert('vehicleCatalog', {
        brand: s.brand,
        model: s.model,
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
    return { added, total: CATALOG_SEED.length };
  },
});
