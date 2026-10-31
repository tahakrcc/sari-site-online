import { v } from 'convex/values';
import { internalQuery } from './_generated/server';
import { internalMutation } from './functions';
import { CATALOG_SEED } from './lib/catalogSeed';
import { catalogSearchText } from './lib/catalogSearch';
import { createSystemListingFromModel } from './lib/systemGeneration';

// Kullanıcının onayladığı 30 yeni Meshy modeli. Tekrar çalıştırılabilir yerel/canlı içe aktarım.
const slugs = [
  'bmv-116i', 'bmv-x5', 'jaguar-f-type', 'jaguar-x-type', 'pejo-rcz', 'pejo-408',
  'cupra-formentor', 'alfa-romeo-giulietta', 'forde-kuga', 'lamborni-urus',
  'suzuko-vitara', 'volvi-ex30', 'volksberg-polo', 'tesva-modul-s', 'tesva-cybertruck',
  'toyoda-supra', 'porse-taykan', 'porse-911', 'fiot-uno', 'byd-atto-3',
  'benley-continental-gt', 'chery-tiggo-7-pro', 'vespo-primavera-150',
  'honva-pcx-125', 'yamaho-r125', 'kawasoo-ninjo-zx10r', 'dukati-panigale-v4',
  'beneto-oceanis-46-1', 'lagun-42', 'klab-kar-onward-4',
] as const;

export const importCatalog = internalMutation({
  args: {},
  returns: v.object({ added: v.number(), existing: v.number(), missingModels: v.array(v.string()) }),
  handler: async (ctx) => {
    let added = 0;
    let existing = 0;
    const missingModels: string[] = [];
    for (const slug of slugs) {
      const seed = CATALOG_SEED.find((row) => row.model3d === slug);
      if (!seed) throw new Error(`Katalog tanımı eksik: ${slug}`);
      const model = await ctx.db.query('vehicleModels').withIndex('by_slug', (q) => q.eq('slug', slug)).unique();
      if (!model) { missingModels.push(slug); continue; }
      const row = await ctx.db.query('vehicleCatalog')
        .withIndex('by_brand_and_model', (q) => q.eq('brand', seed.brand).eq('model', seed.model))
        .unique();
      if (row) { existing += 1; continue; }
      await ctx.db.insert('vehicleCatalog', {
        ...seed,
        normalizedKey: `${seed.brand}__${seed.model}`.toLocaleLowerCase('tr-TR'),
        searchText: catalogSearchText(seed.brand, seed.model),
        albumVolume: 'road-v2',
        createdAt: Date.now(),
      });
      added += 1;
    }
    return { added, existing, missingModels };
  },
});

export const attachPreview = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  returns: v.boolean(),
  handler: async (ctx, { slug, storageId }) => {
    if (!slugs.some((candidate) => candidate === slug)) throw new Error('Bu model içe aktarım listesinde değil.');
    const file = await ctx.db.system.get('_storage', storageId);
    if (!file || file.contentType !== 'image/png' || file.size > 2_000_000) throw new Error('Geçerli PNG önizleme bulunamadı.');
    const row = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', (q) => q.eq('model3d', slug)).unique();
    if (!row) throw new Error('Katalog kaydı bulunamadı.');
    if (row.photos?.length) return false;
    await ctx.db.patch(row._id, { photos: [storageId], updatedAt: Date.now() });
    return true;
  },
});

export const status = internalQuery({
  args: {},
  returns: v.object({ total: v.number(), modelFiles: v.number(), catalogRows: v.number(), previews: v.number(), missingModels: v.array(v.string()), missingCatalog: v.array(v.string()) }),
  handler: async (ctx) => {
    let modelFiles = 0;
    let catalogRows = 0;
    let previews = 0;
    const missingModels: string[] = [];
    const missingCatalog: string[] = [];
    for (const slug of slugs) {
      const model = await ctx.db.query('vehicleModels').withIndex('by_slug', (q) => q.eq('slug', slug)).unique();
      const row = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', (q) => q.eq('model3d', slug)).unique();
      if (model) modelFiles += 1; else missingModels.push(slug);
      if (row) catalogRows += 1; else missingCatalog.push(slug);
      if (row?.photos?.length) previews += 1;
    }
    return { total: slugs.length, modelFiles, catalogRows, previews, missingModels, missingCatalog };
  },
});

// Yerel katalog içe aktarımından sonra eksik kalan vitrin ilanını oluşturur.
// Aynı model için aktif ilan varsa tekrar çalıştırmak ikinci ilan üretmez.
export const seedMissingListing = internalMutation({
  args: { slug: v.string() },
  returns: v.object({ created: v.boolean(), brand: v.string(), model: v.string() }),
  handler: async (ctx, { slug }) => {
    if (!slugs.some((candidate) => candidate === slug)) throw new Error('Model içe aktarım listesinde değil.');
    const catalog = await ctx.db.query('vehicleCatalog')
      .withIndex('by_model3d', (q) => q.eq('model3d', slug)).unique();
    if (!catalog) throw new Error(`Katalog kaydı bulunamadı: ${slug}`);
    const active = await ctx.db.query('listings')
      .withIndex('by_status_and_brand_and_model_and_publishedAt', (q) => q.eq('status', 'active').eq('brand', catalog.brand).eq('model', catalog.model))
      .first();
    if (active) return { created: false, brand: catalog.brand, model: catalog.model };
    await createSystemListingFromModel(ctx, catalog, Date.now());
    return { created: true, brand: catalog.brand, model: catalog.model };
  },
});
