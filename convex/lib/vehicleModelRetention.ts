import type { MutationCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';

export async function retainVersion(ctx: MutationCtx, model: Doc<'vehicleModels'>) {
  const saved = await ctx.db.query('vehicleModelVersions')
    .withIndex('by_slug_and_storageId', q => q.eq('slug', model.slug).eq('storageId', model.storageId)).unique();
  if (!saved) await ctx.db.insert('vehicleModelVersions', {
    slug: model.slug, storageId: model.storageId, updatedAt: model.updatedAt, retainedAt: Date.now(),
  });
}

