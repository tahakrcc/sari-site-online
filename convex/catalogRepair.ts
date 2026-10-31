import { v } from 'convex/values';
import { internalMutation } from './functions';
import { CATALOG_SEED } from './lib/catalogSeed';
import { catalogSearchText } from './lib/catalogSearch';

export const attachPreviewLocal = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    if (!['http://127.0.0.1:3210', 'http://127.0.0.1:3220'].includes(process.env.CONVEX_CLOUD_URL ?? '')) throw new Error('LOCAL_CATALOG_REPAIR_ONLY');
    const file = await ctx.db.system.get(args.storageId);
    if (!file || file.contentType !== 'image/png' || file.size > 2_000_000) throw new Error('INVALID_PREVIEW');
    const row = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', args.slug)).unique();
    if (!row) throw new Error('MISSING_CATALOG');
    if (row.photos?.length) return false;
    await ctx.db.patch(row._id, { photos: [args.storageId], updatedAt: Date.now() });
    return true;
  },
});

// Deliberately local-only. Never changes existing prices, photos, or player data.
export const fillMissingLocal = internalMutation({
  args: {},
  returns: v.object({ added: v.number(), existing: v.number(), missingFiles: v.array(v.string()) }),
  handler: async (ctx) => {
    if (!['http://127.0.0.1:3210', 'http://127.0.0.1:3220'].includes(process.env.CONVEX_CLOUD_URL ?? '')) {
      throw new Error('LOCAL_CATALOG_REPAIR_ONLY');
    }
    let added = 0;
    let existing = 0;
    const missingFiles: string[] = [];
    for (const seed of CATALOG_SEED) {
      const row = await ctx.db.query('vehicleCatalog').withIndex('by_brand_and_model', q => q.eq('brand', seed.brand).eq('model', seed.model)).unique();
      if (row) { existing++; continue; }
      const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', seed.model3d)).unique();
      if (!model || !await ctx.db.system.get(model.storageId)) { missingFiles.push(seed.model3d); continue; }
      await ctx.db.insert('vehicleCatalog', {
        ...seed,
        normalizedKey: `${seed.brand}__${seed.model}`.toLocaleLowerCase('tr-TR'),
        searchText: catalogSearchText(seed.brand, seed.model),
        createdAt: Date.now(),
      });
      added++;
    }
    return { added, existing, missingFiles };
  },
});
