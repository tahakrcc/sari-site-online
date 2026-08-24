import { v } from 'convex/values';
import { query, mutation, internalMutation, internalQuery } from './_generated/server';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { MODEL_OPTIMIZATION_PROFILE } from './lib/vehicleModelPolicy';
import { createAdminUploadIntent, adminUploadPurposeValidator, consumeAdminModel } from './uploadSecurity';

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

// slug → storageId eşlemesini kaydet/güncelle (upsert). Eski dosyayı temizler.
export const register = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, { slug, storageId }) => {
    const existing = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (existing) {
      if (existing.storageId !== storageId) await ctx.storage.delete(existing.storageId);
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
    if (existing && existing.storageId !== args.optimizedStorageId) await ctx.storage.delete(existing.storageId);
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
    if (args.rawStorageId !== args.optimizedStorageId) await ctx.storage.delete(args.rawStorageId).catch(() => undefined);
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
    for (const storageId of storageIds) await ctx.storage.delete(storageId).catch(() => undefined);
    return null;
  },
});

// Tüm modellerin { slug, url } listesi — istemci bir kez çekip harita kurar.
export const getAll = query({
  args: {},
  returns: v.array(v.object({
    slug: v.string(),
    url: v.union(v.string(), v.null()),
    originalSize: v.optional(v.number()),
    optimizedSize: v.optional(v.number()),
    optimization: v.optional(v.string()),
  })),
  handler: async (ctx) => {
    const rows = await ctx.db.query('vehicleModels').take(500);
    return Promise.all(
      rows.map(async (row) => {
        const url = await ctx.storage.getUrl(row.storageId);
        return {
          slug: row.slug,
          url: url ? `${url}?ext=.glb` : null,
          originalSize: row.originalSize,
          optimizedSize: row.optimizedSize,
          optimization: row.optimization,
        };
      }),
    );
  },
});

// Tek slug için URL.
export const getUrl = query({
  args: { slug: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { slug }) => {
    const row = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!row) return null;
    const url = await ctx.storage.getUrl(row.storageId);
    return url ? `${url}?ext=.glb` : null;
  },
});
