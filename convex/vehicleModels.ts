import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, internalQuery } from './_generated/server';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { MODEL_OPTIMIZATION_PROFILE } from './lib/vehicleModelPolicy';
import { createAdminUploadIntent, adminUploadPurposeValidator, consumeAdminModel } from './uploadSecurity';
import { retainVersion } from './lib/vehicleModelRetention';
import type { MutationCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';


async function deleteUnusedUpload(ctx: MutationCtx, storageId: Id<'_storage'>) {
  if (await ctx.db.query('vehicleModels').withIndex('by_storageId', q => q.eq('storageId', storageId)).first()) return;
  if (await ctx.db.query('vehicleModelVersions').withIndex('by_storageId', q => q.eq('storageId', storageId)).first()) return;
  await ctx.storage.delete(storageId);
}

// 3D araç modeli (glb) kayıt/erişim katmanı.
// Yükleme mutation'ları `internalMutation` — yalnızca `npx convex run` / sunucu
// tarafından çağrılır, istemciye açık değildir. Okuma query'leri herkese açıktır
// (modeller hassas değil; uygulama URL ile çeker).

// Yükleme URL'i üret (script: `npx convex run vehicleModels:generateUploadUrl`).
export const generateUploadUrl = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});

// Replacements preserve old quiz URLs and allow rollback to a retained storage ID.
export const register = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, { slug, storageId }) => {
    if (!await ctx.db.system.get(storageId)) throw new Error('Model dosyası bulunamadı.');
    const existing = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (existing) {
      if (existing.storageId !== storageId) await retainVersion(ctx, existing);
      await ctx.db.patch(existing._id, { storageId, updatedAt: Date.now() });
    } else {
      await ctx.db.insert('vehicleModels', { slug, storageId, updatedAt: Date.now() });
    }
    return null;
  },
});

// --- Admin web (istemci) tarafından çağrılabilen, admin-korumalı 3D yükleme ---
// (internal sürümler CLI/script içindir; bunlar admin panelin dosya yüklemesi içindir.)

export const adminGenerateUploadUrl = mutation({
  args: { purpose: adminUploadPurposeValidator, targetKey: v.string() },
  returns: v.object({ uploadUrl: v.string(), token: v.string() }),
  handler: async (ctx, args) => {
    return createAdminUploadIntent(ctx, args.purpose, args.targetKey);
  },
});

export const assertCurrentAdmin = internalQuery({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return true;
  },
});

export const commitProcessed = internalMutation({
  args: {
    slug: v.string(),
    rawStorageId: v.id('_storage'),
    optimizedStorageId: v.id('_storage'),
    uploadToken: v.string(),
    originalFileName: v.string(),
    originalSize: v.number(),
    optimizedSize: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    await consumeAdminModel(ctx, admin._id, args.uploadToken, args.rawStorageId, args.slug);
    const existing = await ctx.db.query('vehicleModels').withIndex('by_slug', (q) => q.eq('slug', args.slug)).unique();
    if (!await ctx.db.system.get(args.optimizedStorageId)) throw new Error('Model dosyası bulunamadı.');
    if (existing && existing.storageId !== args.optimizedStorageId) await retainVersion(ctx, existing);
    const fields = {
      storageId: args.optimizedStorageId,
      originalFileName: args.originalFileName.slice(0, 120),
      originalSize: args.originalSize,
      optimizedSize: args.optimizedSize,
      optimization: MODEL_OPTIMIZATION_PROFILE,
      updatedAt: Date.now(),
    };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert('vehicleModels', { slug: args.slug, ...fields });
    if (args.rawStorageId !== args.optimizedStorageId) await deleteUnusedUpload(ctx, args.rawStorageId).catch(() => undefined);
    await recordAdminAction(ctx, admin, {
      action: existing ? 'vehicle_model_replace' : 'vehicle_model_upload',
      detail: `${args.slug} · ${args.originalSize} → ${args.optimizedSize} byte`,
    });
    return null;
  },
});

export const discardUpload = internalMutation({
  args: { storageIds: v.array(v.id('_storage')) },
  returns: v.null(),
  handler: async (ctx, { storageIds }) => {
    await requireAdmin(ctx);
    for (const storageId of storageIds) await deleteUnusedUpload(ctx, storageId).catch(() => undefined);
    return null;
  },
});

const modelListItemValidator = v.object({
  slug: v.string(),
  url: v.union(v.string(), v.null()),
  updatedAt: v.number(),
  originalSize: v.optional(v.number()),
  optimizedSize: v.optional(v.number()),
  optimization: v.optional(v.string()),
});

const legacyModelListItemValidator = v.object({
  slug: v.string(),
  url: v.union(v.string(), v.null()),
  originalSize: v.optional(v.number()),
  optimizedSize: v.optional(v.number()),
  optimization: v.optional(v.string()),
});

// 1.0.2 mağaza paketi model URL'lerini toplu bekliyor. Yeni istemci yalnızca
// gereken slug'ı `getSource` ile çeker; eski yüzey 500 kayıtla sınırlı tutulur.
export const getAll = query({
  args: {},
  returns: v.array(legacyModelListItemValidator),
  handler: async (ctx) => {
    const rows = await ctx.db.query('vehicleModels').withIndex('by_slug').take(500);
    return Promise.all(rows.map(async (row) => {
      const url = await ctx.storage.getUrl(row.storageId);
      return {
        slug: row.slug,
        url: url ? `${url}?ext=.glb` : null,
        originalSize: row.originalSize,
        optimizedSize: row.optimizedSize,
        optimization: row.optimization,
      };
    }));
  },
});

// Yönetim paneli için cursor tabanlı 3D model listesi. Mobil uygulama bütün
// modelleri çekmek yerine aşağıdaki getSource sorgusuyla yalnız gereken modeli alır.
export const listPaged = query({
  args: { paginationOpts: paginationOptsValidator, search: v.optional(v.string()) },
  returns: paginationResultValidator(modelListItemValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const search = args.search?.trim().toLowerCase() ?? '';
    const result = search
      ? await ctx.db
        .query('vehicleModels')
        .withSearchIndex('search_slug', (q) => q.search('slug', search))
        .paginate(args.paginationOpts)
      : await ctx.db
        .query('vehicleModels')
        .withIndex('by_slug')
        .paginate(args.paginationOpts);
    const page = await Promise.all(result.page.map(async (row) => {
      const url = await ctx.storage.getUrl(row.storageId);
      return {
        slug: row.slug,
        url: url ? `${url}?ext=.glb` : null,
        updatedAt: row.updatedAt,
        originalSize: row.originalSize,
        optimizedSize: row.optimizedSize,
        optimization: row.optimization,
      };
    }));
    return { ...result, page };
  },
});

// Tek slug için URL ve sürüm bilgisi. updatedAt istemci önbelleğinin aynı model
// yenilendiğinde güvenli biçimde geçersiz kılınmasını sağlar.
export const getSource = query({
  args: { slug: v.string() },
  returns: v.union(
    v.object({ slug: v.string(), url: v.string(), updatedAt: v.number() }),
    v.null(),
  ),
  handler: async (ctx, { slug }) => {
    const normalizedSlug = slug.trim().toLowerCase();
    if (!normalizedSlug || normalizedSlug.length > 120) return null;
    const row = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', normalizedSlug))
      .unique();
    if (!row) return null;
    const url = await ctx.storage.getUrl(row.storageId);
    return url ? { slug: row.slug, url: `${url}?ext=.glb`, updatedAt: row.updatedAt } : null;
  },
});
