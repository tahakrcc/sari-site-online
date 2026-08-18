import { v } from 'convex/values';
import { query, mutation, internalMutation } from './_generated/server';
import { requirePlayer } from './lib/players';

// 3D araç modeli (glb) kayıt/erişim katmanı.
// Yükleme mutation'ları `internalMutation` — yalnızca `npx convex run` / sunucu
// tarafından çağrılır, istemciye açık değildir. Okuma query'leri herkese açıktır
// (modeller hassas değil; uygulama URL ile çeker).

// Yükleme URL'i üret (script: `npx convex run vehicleModels:generateUploadUrl`).
export const generateUploadUrl = internalMutation({
  args: {},
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});

// slug → storageId eşlemesini kaydet/güncelle (upsert). Eski dosyayı temizler.
export const register = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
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
  },
});

// --- Admin web (istemci) tarafından çağrılabilen, admin-korumalı 3D yükleme ---
// (internal sürümler CLI/script içindir; bunlar admin panelin dosya yüklemesi içindir.)

export const adminGenerateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin 3D model yükleyebilir.');
    return ctx.storage.generateUploadUrl();
  },
});

export const adminRegister = mutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  handler: async (ctx, { slug, storageId }) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin model kaydedebilir.');
    const cleanSlug = slug.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(cleanSlug)) throw new Error('Geçersiz slug (yalnızca küçük harf, rakam, tire).');
    const existing = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', cleanSlug))
      .unique();
    if (existing) {
      if (existing.storageId !== storageId) await ctx.storage.delete(existing.storageId);
      await ctx.db.patch(existing._id, { storageId, updatedAt: Date.now() });
    } else {
      await ctx.db.insert('vehicleModels', { slug: cleanSlug, storageId, updatedAt: Date.now() });
    }
    return cleanSlug;
  },
});

// Tüm modellerin { slug, url } listesi — istemci bir kez çekip harita kurar.
export const getAll = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('vehicleModels').collect();
    return Promise.all(
      rows.map(async (row) => ({ slug: row.slug, url: await ctx.storage.getUrl(row.storageId) })),
    );
  },
});

// Tek slug için URL.
export const getUrl = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const row = await ctx.db
      .query('vehicleModels')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    return row ? ctx.storage.getUrl(row.storageId) : null;
  },
});
