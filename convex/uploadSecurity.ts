import { internalMutation } from './functions';
import { getAuthSessionId } from '@convex-dev/auth/server';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { env, internalQuery, type MutationCtx } from './_generated/server';
import { requireAdmin } from './lib/admin';
import { requirePlayer } from './lib/players';
import { imageMetadataValidationError } from './lib/imagePolicy';
import { MAX_RAW_MODEL_BYTES } from './lib/vehicleModelPolicy';

export const UPLOAD_INTENT_TTL_MS = 15 * 60 * 1000;
export const UNCLAIMED_MEDIA_TTL_MS = 24 * 60 * 60 * 1000;
export const LISTING_UPLOAD_CONCURRENT_LIMIT = 12;
export const ADMIN_UPLOAD_CONCURRENT_LIMIT = 20;
// Bir yönetim bakım turu en fazla 100 sistem ilanı × 4 fotoğraf üretebilir.
// Yönetici koduyla korunan admin araçlarının katalog fotoğraflarıyla aynı gün çalışmasına
// da yer bırak; oyuncu yükleme kotası bundan bağımsızdır.
export const ADMIN_UPLOAD_DAILY_LIMIT = 1_000;
const CLEANUP_BATCH = 100;
const CLEANUP_RETRY_DELAY_MS = 5 * 60 * 1000;

export const adminUploadPurposeValidator = v.union(
  v.literal('catalog_photo'),
  v.literal('system_listing_photo'),
  v.literal('vehicle_model'),
  v.literal('tk_chest_artwork'),
  v.literal('brokerage_scene'),
);
export type AdminUploadPurpose = 'catalog_photo' | 'system_listing_photo' | 'vehicle_model' | 'tk_chest_artwork' | 'brokerage_scene';

function cleanTargetKey(value: string): string {
  const target = value.trim();
  if (target.length < 1 || target.length > 100) throw new Error('Yükleme hedefi geçersiz.');
  return target;
}

export async function createAdminUploadIntent(ctx: MutationCtx, purpose: AdminUploadPurpose, targetKeyValue: string) {
  const admin = await requireAdmin(ctx);
  const authSessionId = await getAuthSessionId(ctx);
  if (!authSessionId) throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  const now = Date.now();
  const hourBucket = Math.floor(now / (60 * 60 * 1000));
  const recentUsage = await ctx.db.query('adminUploadUsage')
    .withIndex('by_admin_hour', (q) => q.eq('adminId', admin._id).gte('hourBucket', hourBucket - 24))
    .take(25);
  if (recentUsage.reduce((total, row) => total + row.count, 0) >= ADMIN_UPLOAD_DAILY_LIMIT) {
    throw new Error('Günlük admin dosya yükleme sınırına ulaşıldı. Daha sonra tekrar deneyin.');
  }
  const active = await ctx.db
    .query('adminUploadIntents')
    .withIndex('by_adminId_and_expiresAt', (q) => q.eq('adminId', admin._id).gt('expiresAt', now))
    .order('desc')
    .take(ADMIN_UPLOAD_DAILY_LIMIT + 1);
  if (active.filter((row) => !row.consumedAt).length >= ADMIN_UPLOAD_CONCURRENT_LIMIT) {
    throw new Error('Çok fazla eşzamanlı admin yüklemesi var. Mevcut yüklemeleri tamamlayın.');
  }
  const token = crypto.randomUUID();
  const uploadBoundRequired = purpose !== 'vehicle_model';
  await ctx.db.insert('adminUploadIntents', {
    adminId: admin._id,
    authSessionId,
    token,
    uploadBoundRequired,
    purpose,
    targetKey: cleanTargetKey(targetKeyValue),
    expiresAt: now + UPLOAD_INTENT_TTL_MS,
  });
  const usage = recentUsage.find((row) => row.hourBucket === hourBucket);
  if (usage) await ctx.db.patch(usage._id, { count: usage.count + 1 });
  else await ctx.db.insert('adminUploadUsage', { adminId: admin._id, hourBucket, count: 1 });
  if (!uploadBoundRequired) return { uploadUrl: await ctx.storage.generateUploadUrl(), token };
  const uploadUrl = new URL('/admin/photo-upload', env.CONVEX_SITE_URL);
  uploadUrl.searchParams.set('token', token);
  return { uploadUrl: uploadUrl.toString(), token };
}

const reservationValidator = v.object({ state: v.union(v.literal('reserved'), v.literal('verified')), size: v.number() });

export const canUploadPhoto = internalQuery({
  args: { token: v.string(), admin: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    if (args.admin) {
      const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
      return Boolean(intent && intent.uploadBoundRequired && intent.purpose !== 'vehicle_model'
        && intent.expiresAt > now && !intent.storageId && !intent.uploadingAt && !intent.processingAt && !intent.verifiedAt && !intent.consumedAt);
    }
    const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    return Boolean(intent && intent.uploadBoundRequired && intent.expiresAt > now
      && !intent.storageId && !intent.uploadingAt && !intent.processingAt && !intent.usedAt);
  },
});

export const startPhotoUpload = internalMutation({
  args: { token: v.string(), admin: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    if (args.admin) {
      const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
      if (!intent || !intent.uploadBoundRequired || intent.purpose === 'vehicle_model' || intent.expiresAt <= now
        || intent.storageId || intent.uploadingAt || intent.processingAt || intent.verifiedAt || intent.consumedAt) return false;
      await ctx.db.patch(intent._id, { uploadingAt: now });
      return true;
    }
    const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!intent || !intent.uploadBoundRequired || intent.expiresAt <= now || intent.storageId
      || intent.uploadingAt || intent.processingAt || intent.usedAt) return false;
    await ctx.db.patch(intent._id, { uploadingAt: now });
    return true;
  },
});

export const releasePhotoUpload = internalMutation({
  args: { token: v.string(), admin: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.admin) {
      const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
      if (intent?.uploadingAt && !intent.storageId) await ctx.db.patch(intent._id, { uploadingAt: undefined });
    } else {
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
      if (intent?.uploadingAt && !intent.storageId) await ctx.db.patch(intent._id, { uploadingAt: undefined });
    }
    return null;
  },
});

export const reserveListingImage = internalMutation({
  args: { token: v.string(), storageId: v.id('_storage') },
  returns: reservationValidator,
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    const now = Date.now();
    if (!intent || intent.playerId !== player._id || intent.expiresAt <= now) throw new Error('Yükleme oturumu geçersiz veya süresi dolmuş.');
    if (intent.usedAt && intent.storageId === args.storageId) {
      const existing = await ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', args.storageId)).unique();
      if (existing?.playerId === player._id) return { state: 'verified' as const, size: existing.size };
    }
    if (intent.uploadBoundRequired && intent.storageId !== args.storageId) throw new Error('Fotoğraf bu yükleme oturumuna ait değil.');
    if (intent.usedAt || intent.processingAt || (intent.storageId && intent.storageId !== args.storageId)) throw new Error('Yükleme oturumu daha önce kullanılmış veya işleniyor.');
    const metadata = await ctx.db.system.get('_storage', args.storageId);
    if (!metadata) throw new Error('Yüklenen dosya bulunamadı.');
    const duplicate = await ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', args.storageId)).unique();
    if (duplicate) throw new Error('Bu dosya daha önce kaydedilmiş.');
    const adminUpload = await ctx.db.query('adminUploadIntents').withIndex('by_storageId', (q) => q.eq('storageId', args.storageId)).unique();
    if (adminUpload) throw new Error('Bu dosya başka bir yükleme akışına aittir.');
    const otherListingIntent = await ctx.db.query('listingUploadIntents').withIndex('by_storageId', (q) => q.eq('storageId', args.storageId)).unique();
    if (otherListingIntent && otherListingIntent._id !== intent._id) throw new Error('Bu dosya başka bir yükleme akışına aittir.');
    const error = imageMetadataValidationError({
      size: metadata.size,
      contentType: intent.uploadBoundRequired ? intent.uploadedContentType : metadata.contentType,
    });
    if (error) throw new Error(error);
    await ctx.db.patch(intent._id, { storageId: args.storageId, processingAt: now });
    return { state: 'reserved' as const, size: metadata.size };
  },
});

// HTTP yüklemesi bir kullanıcı oturumundan bağımsız çalışır. Rastgele üretilmiş,
// kısa ömürlü intent token'ı yüklemeyi tek bir oyuncuya ve tek bir dosyaya bağlar.
export const bindListingUpload = internalMutation({
  args: { token: v.string(), storageId: v.id('_storage'), contentType: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!intent || !intent.uploadBoundRequired || intent.expiresAt <= Date.now() || intent.storageId || !intent.uploadingAt || intent.usedAt || intent.processingAt) {
      throw new Error('Yükleme oturumu geçersiz veya süresi dolmuş.');
    }
    const metadata = await ctx.db.system.get('_storage', args.storageId);
    if (!metadata) throw new Error('Yüklenen dosya bulunamadı.');
    const error = imageMetadataValidationError({ size: metadata.size, contentType: args.contentType });
    if (error) throw new Error(error);
    await ctx.db.patch(intent._id, { storageId: args.storageId, uploadedContentType: args.contentType, uploadingAt: undefined });
    return null;
  },
});

export const bindAdminPhotoUpload = internalMutation({
  args: { token: v.string(), storageId: v.id('_storage'), contentType: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!intent || !intent.uploadBoundRequired || intent.purpose === 'vehicle_model' || intent.expiresAt <= Date.now()
      || intent.storageId || !intent.uploadingAt || intent.processingAt || intent.verifiedAt || intent.consumedAt) {
      throw new Error('Admin yükleme oturumu geçersiz veya süresi dolmuş.');
    }
    const metadata = await ctx.db.system.get('_storage', args.storageId);
    if (!metadata) throw new Error('Yüklenen dosya bulunamadı.');
    const error = imageMetadataValidationError({ size: metadata.size, contentType: args.contentType });
    if (error) throw new Error(error);
    await ctx.db.patch(intent._id, { storageId: args.storageId, uploadedContentType: args.contentType, uploadingAt: undefined });
    return null;
  },
});

export const enqueueOrphanStorage = internalMutation({
  args: { storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('uploadCleanupQueue').withIndex('by_storageId', (q) => q.eq('storageId', args.storageId)).unique();
    if (!existing) await ctx.db.insert('uploadCleanupQueue', { storageId: args.storageId, createdAt: Date.now() });
    return null;
  },
});

export const completeListingImage = internalMutation({
  args: {
    token: v.string(), storageId: v.id('_storage'), contentType: v.string(), width: v.number(), height: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!intent || intent.playerId !== player._id || intent.storageId !== args.storageId || !intent.processingAt || intent.expiresAt <= Date.now()) {
      throw new Error('Yükleme oturumu geçersiz veya süresi dolmuş.');
    }
    const existing = await ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', args.storageId)).unique();
    if (!existing) {
      await ctx.db.insert('listingMediaUploads', {
        playerId: player._id,
        storageId: args.storageId,
        contentType: args.contentType,
        size: (await ctx.db.system.get('_storage', args.storageId))?.size ?? 0,
        createdAt: Date.now(),
        cleanupAt: Date.now() + UNCLAIMED_MEDIA_TTL_MS,
      });
    }
    await ctx.db.patch(intent._id, { usedAt: Date.now(), processingAt: undefined });
    return null;
  },
});

export const reserveAdminUpload = internalMutation({
  args: { token: v.string(), storageId: v.id('_storage'), purpose: adminUploadPurposeValidator, targetKey: v.string() },
  returns: reservationValidator,
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const sessionId = await getAuthSessionId(ctx);
    const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    const now = Date.now();
    if (!sessionId || !intent || intent.adminId !== admin._id || intent.authSessionId !== sessionId || intent.expiresAt <= now
      || intent.purpose !== args.purpose || intent.targetKey !== cleanTargetKey(args.targetKey)) {
      throw new Error('Admin yükleme oturumu geçersiz veya süresi dolmuş.');
    }
    if (intent.verifiedAt && intent.storageId === args.storageId) return { state: 'verified' as const, size: intent.size ?? 0 };
    if (intent.uploadBoundRequired && intent.storageId !== args.storageId) throw new Error('Fotoğraf bu admin yükleme oturumuna ait değil.');
    if (intent.consumedAt || intent.processingAt || (intent.storageId && intent.storageId !== args.storageId)) throw new Error('Admin yükleme oturumu daha önce kullanılmış veya işleniyor.');
    const metadata = await ctx.db.system.get('_storage', args.storageId);
    if (!metadata) throw new Error('Yüklenen dosya bulunamadı.');
    const duplicate = await ctx.db.query('adminUploadIntents').withIndex('by_storageId', (q) => q.eq('storageId', args.storageId)).unique();
    if (duplicate && duplicate._id !== intent._id) throw new Error('Bu dosya başka bir yükleme akışına aittir.');
    const listingUpload = await ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', args.storageId)).unique();
    if (listingUpload) throw new Error('Bu dosya başka bir yükleme akışına aittir.');
    const listingIntent = await ctx.db.query('listingUploadIntents').withIndex('by_storageId', (q) => q.eq('storageId', args.storageId)).unique();
    if (listingIntent) throw new Error('Bu dosya başka bir yükleme akışına aittir.');
    if (args.purpose === 'vehicle_model') {
      if (metadata.size > MAX_RAW_MODEL_BYTES) throw new Error('Ham GLB dosyası en fazla 80 MB olabilir.');
    } else {
      const error = imageMetadataValidationError({
        size: metadata.size,
        contentType: intent.uploadBoundRequired ? intent.uploadedContentType : metadata.contentType,
      });
      if (error) throw new Error(error);
    }
    await ctx.db.patch(intent._id, { storageId: args.storageId, processingAt: now, size: metadata.size });
    return { state: 'reserved' as const, size: metadata.size };
  },
});

export const completeAdminImage = internalMutation({
  args: {
    token: v.string(), storageId: v.id('_storage'), purpose: adminUploadPurposeValidator, targetKey: v.string(),
    contentType: v.string(), width: v.number(), height: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const sessionId = await getAuthSessionId(ctx);
    const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!sessionId || !intent || intent.adminId !== admin._id || intent.authSessionId !== sessionId || intent.storageId !== args.storageId
      || intent.purpose !== args.purpose || intent.targetKey !== cleanTargetKey(args.targetKey) || !intent.processingAt || intent.expiresAt <= Date.now()) {
      throw new Error('Admin yükleme oturumu geçersiz veya süresi dolmuş.');
    }
    await ctx.db.patch(intent._id, {
      processingAt: undefined,
      verifiedAt: Date.now(),
      contentType: args.contentType,
      width: args.width,
      height: args.height,
    });
    return null;
  },
});

export const discardReservedUpload = internalMutation({
  args: { token: v.string(), storageId: v.id('_storage'), admin: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    if (args.admin) {
      const actor = await requireAdmin(ctx);
      const row = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
      if (!row || row.adminId !== actor._id || row.storageId !== args.storageId || row.consumedAt) return false;
      try { await ctx.storage.delete(args.storageId); } catch { return false; }
      await ctx.db.delete(row._id);
      return true;
    }
    const actor = await requirePlayer(ctx);
    const row = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    if (!row || row.playerId !== actor._id || row.storageId !== args.storageId || row.usedAt) return false;
    try { await ctx.storage.delete(args.storageId); } catch { return false; }
    await ctx.db.delete(row._id);
    return true;
  },
});

export async function consumeAdminImages(
  ctx: MutationCtx,
  adminId: Id<'players'>,
  purpose: Exclude<AdminUploadPurpose, 'vehicle_model'>,
  targetKey: string,
  storageIds: Id<'_storage'>[],
) {
  const sessionId = await getAuthSessionId(ctx);
  if (!sessionId) throw new Error('ADMIN_ACCESS_CODE_REQUIRED');
  const unique = new Set(storageIds);
  if (storageIds.length < 1 || storageIds.length > 4 || unique.size !== storageIds.length) throw new Error('1–4 benzersiz fotoğraf gereklidir.');
  const intents = await Promise.all(storageIds.map((storageId) => ctx.db.query('adminUploadIntents').withIndex('by_storageId', (q) => q.eq('storageId', storageId)).unique()));
  for (const intent of intents) {
    if (!intent || intent.adminId !== adminId || intent.authSessionId !== sessionId || intent.purpose !== purpose
      || intent.targetKey !== targetKey || !intent.verifiedAt || intent.consumedAt || intent.expiresAt <= Date.now()) {
      throw new Error('Fotoğraflardan biri doğrulanmadı, başka akışa ait veya daha önce kullanıldı.');
    }
  }
  const now = Date.now();
  for (const intent of intents) await ctx.db.patch(intent!._id, { consumedAt: now });
}

export async function consumeAdminModel(
  ctx: MutationCtx,
  adminId: Id<'players'>,
  token: string,
  storageId: Id<'_storage'>,
  targetKey: string,
) {
  const sessionId = await getAuthSessionId(ctx);
  const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
  if (!sessionId || !intent || intent.adminId !== adminId || intent.authSessionId !== sessionId || intent.purpose !== 'vehicle_model'
    || intent.targetKey !== targetKey || intent.storageId !== storageId || !intent.processingAt || intent.consumedAt || intent.expiresAt <= Date.now()) {
    throw new Error('3D model yükleme oturumu geçersiz veya daha önce kullanılmış.');
  }
  await ctx.db.patch(intent._id, { processingAt: undefined, verifiedAt: Date.now(), consumedAt: Date.now() });
}

export const cleanupExpired = internalMutation({
  args: {},
  returns: v.object({ deletedIntents: v.number(), deletedMedia: v.number(), deletedUsage: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const listingIntents = await ctx.db.query('listingUploadIntents').withIndex('by_expiresAt', (q) => q.lte('expiresAt', now)).take(CLEANUP_BATCH);
    const adminIntents = await ctx.db.query('adminUploadIntents').withIndex('by_expiresAt', (q) => q.lte('expiresAt', now)).take(CLEANUP_BATCH);
    const media = await ctx.db.query('listingMediaUploads').withIndex('by_cleanupAt', (q) => q.lte('cleanupAt', now)).take(CLEANUP_BATCH);
    const expiredHour = Math.floor((now - 25 * 60 * 60 * 1000) / (60 * 60 * 1000));
    const usage = await ctx.db.query('listingUploadUsage').withIndex('by_hourBucket', (q) => q.lt('hourBucket', expiredHour)).take(CLEANUP_BATCH);
    const adminUsage = await ctx.db.query('adminUploadUsage').withIndex('by_hourBucket', (q) => q.lt('hourBucket', expiredHour)).take(CLEANUP_BATCH);
    // A failed deletion moves its queue row into the future. Only due rows
    // participate in this batch, so a failing first page cannot starve later work.
    const queued = await ctx.db.query('uploadCleanupQueue')
      .withIndex('by_createdAt', (q) => q.lte('createdAt', now))
      .take(CLEANUP_BATCH);
    let deletedIntents = 0;
    let deletedMedia = 0;
    const deleteStorageIfPresent = async (storageId: Id<'_storage'>) => {
      if (!(await ctx.db.system.get('_storage', storageId))) return true;
      try {
        await ctx.storage.delete(storageId);
        return true;
      } catch {
        return false;
      }
    };
    const queueFailedStorage = async (storageId: Id<'_storage'>) => {
      const existing = await ctx.db.query('uploadCleanupQueue')
        .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
        .unique();
      if (!existing) await ctx.db.insert('uploadCleanupQueue', { storageId, createdAt: now + CLEANUP_RETRY_DELAY_MS });
    };
    for (const row of media) {
      if (!row.claimedAt) {
        if (!(await deleteStorageIfPresent(row.storageId))) await queueFailedStorage(row.storageId);
      }
      await ctx.db.delete(row._id);
      deletedMedia += 1;
    }
    for (const row of listingIntents) {
      if (row.storageId && !row.usedAt) {
        if (!(await deleteStorageIfPresent(row.storageId))) await queueFailedStorage(row.storageId);
      }
      await ctx.db.delete(row._id);
      deletedIntents += 1;
    }
    for (const row of adminIntents) {
      if (row.storageId && !row.consumedAt) {
        if (!(await deleteStorageIfPresent(row.storageId))) await queueFailedStorage(row.storageId);
      }
      await ctx.db.delete(row._id);
      deletedIntents += 1;
    }
    for (const row of usage) await ctx.db.delete(row._id);
    for (const row of adminUsage) await ctx.db.delete(row._id);
    for (const row of queued) {
      if (!(await deleteStorageIfPresent(row.storageId))) {
        await ctx.db.patch(row._id, { createdAt: now + CLEANUP_RETRY_DELAY_MS });
        continue;
      }
      await ctx.db.delete(row._id);
    }
    if ((listingIntents.length === CLEANUP_BATCH && deletedIntents > 0)
      || (adminIntents.length === CLEANUP_BATCH && deletedIntents > 0)
      || (media.length === CLEANUP_BATCH && deletedMedia > 0)
      || usage.length === CLEANUP_BATCH || adminUsage.length === CLEANUP_BATCH
      || queued.length === CLEANUP_BATCH) {
      await ctx.scheduler.runAfter(0, internal.uploadSecurity.cleanupExpired, {});
    }
    return { deletedIntents, deletedMedia, deletedUsage: usage.length + adminUsage.length };
  },
});
