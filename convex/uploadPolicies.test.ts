/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { validateGlbContainer, validateGltfComplexity, validateGltfTextureDimensions } from './lib/vehicleModelPolicy';

const modules = import.meta.glob('./**/*.*s');

it('retains replaced CLI models, deduplicates history and supports rollback', async () => {
  const t = convexTest(schema, modules);
  const [a, b] = await t.run(async ctx => [await ctx.storage.store(new Blob(['a'])), await ctx.storage.store(new Blob(['b']))]);
  for (const storageId of [a, b, a, b]) await t.mutation(internal.vehicleModels.register, { slug: 'test-model', storageId });
  await t.run(async ctx => {
    expect(await ctx.storage.getUrl(a)).toBeTruthy();
    expect(await ctx.storage.getUrl(b)).toBeTruthy();
    expect(await ctx.db.query('vehicleModelVersions').collect()).toHaveLength(2);
  });
  const expectedUrl = await t.run(ctx => ctx.storage.getUrl(b));
  expect((await t.query(api.vehicleModels.getSource, { slug: 'test-model' }))?.url).toBe(`${expectedUrl}?ext=.glb`);
});

it('retains admin replacements and protects published versions from failed-upload cleanup', async () => {
  const t = convexTest(schema, modules);
  const admin = await createAdmin(t);
  const [old, raw, optimized, abandoned] = await t.run(async ctx => Promise.all(
    ['old', 'raw', 'optimized', 'abandoned'].map(text => ctx.storage.store(new Blob([text], { type: 'model/gltf-binary' }))),
  ));
  await t.mutation(internal.vehicleModels.register, { slug: 'admin-model', storageId: old });
  const { token } = await admin.client.mutation(api.vehicleModels.adminGenerateUploadUrl, { purpose: 'vehicle_model', targetKey: 'admin-model' });
  await admin.client.mutation(internal.uploadSecurity.reserveAdminUpload, { token, storageId: raw, purpose: 'vehicle_model', targetKey: 'admin-model' });
  await admin.client.mutation(internal.vehicleModels.commitProcessed, {
    slug: 'admin-model', rawStorageId: raw, optimizedStorageId: optimized, uploadToken: token,
    originalFileName: 'model.glb', originalSize: 3, optimizedSize: 9,
  });
  await admin.client.mutation(internal.vehicleModels.discardUpload, { storageIds: [old, optimized, abandoned] });
  await t.run(async ctx => {
    expect(await ctx.storage.getUrl(old)).toBeTruthy();
    expect(await ctx.storage.getUrl(optimized)).toBeTruthy();
    expect(await ctx.storage.getUrl(raw)).toBeNull();
    expect(await ctx.storage.getUrl(abandoned)).toBeNull();
  });
  await expect(t.mutation(internal.vehicleModels.commitProcessed, {
    slug: 'admin-model', rawStorageId: raw, optimizedStorageId: optimized, uploadToken: token,
    originalFileName: 'model.glb', originalSize: 3, optimizedSize: 9,
  })).rejects.toThrow();
});

function makeGlb(json = '{}') {
  const encoded = new TextEncoder().encode(json);
  const paddedLength = Math.ceil(encoded.length / 4) * 4;
  const bytes = new Uint8Array(12 + 8 + paddedLength);
  const view = new DataView(bytes.buffer);
  bytes.set([0x67, 0x6c, 0x54, 0x46], 0);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, paddedLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(encoded, 20);
  bytes.fill(0x20, 20 + encoded.length);
  return bytes;
}

async function createAdmin(t: ReturnType<typeof convexTest>) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'upload-admin@example.com' }));
  const { playerId, sessionId } = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert('players', {
      userId, role: 'admin', displayName: 'Upload Admin', username: 'upload-admin', avatarInitials: 'UA', city: 'İstanbul',
      balance: 0, xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5, reputationReviewCount: 0,
      purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
      followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
    });
    const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 86_400_000 });
    await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
    return { playerId, sessionId };
  });
  return { playerId, client: t.withIdentity({ subject: `${userId}|${sessionId}` }) };
}

describe('upload policies', () => {
  it('validates GLB declared length and chunk boundaries', () => {
    const valid = makeGlb();
    expect(validateGlbContainer(valid)).toEqual({ chunkCount: 1 });
    const wrongLength = valid.slice();
    new DataView(wrongLength.buffer).setUint32(8, wrongLength.length + 4, true);
    expect(() => validateGlbContainer(wrongLength)).toThrow('uzunluğu');
    const badChunk = valid.slice();
    new DataView(badChunk.buffer).setUint32(12, 1000, true);
    expect(() => validateGlbContainer(badChunk)).toThrow('chunk');
    expect(() => validateGltfComplexity({ nodes: 5_001, meshes: 1, primitives: 1, accessors: 1, textures: 1, materials: 1 })).toThrow('karmaşıklığı');
    expect(() => validateGltfTextureDimensions(8_193, 1)).toThrow('piksel');
  });

  it('rejects an admin image token used across flows or targets', async () => {
    const t = convexTest(schema, modules);
    const admin = await createAdmin(t);
    const target = await t.run((ctx) => ctx.db.insert('vehicleCatalog', {
      brand: 'Test', model: 'Image', normalizedKey: 'test__image', model3d: 'test-image', category: 'automobile', bodyType: 'Sedan',
      defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1, createdAt: Date.now(),
    }));
    const { token } = await admin.client.mutation(api.vehicleModels.adminGenerateUploadUrl, { purpose: 'catalog_photo', targetKey: String(target) });
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['not-image'], { type: 'image/png' })));
    await expect(admin.client.action(api.imageProcessing.verifyAdminImage, {
      token, storageId, purpose: 'system_listing_photo', targetKey: String(target),
    })).rejects.toThrow('geçersiz');
  });

  it('rejects a storage object already registered to the listing flow', async () => {
    const t = convexTest(schema, modules);
    const admin = await createAdmin(t);
    const target = await t.run((ctx) => ctx.db.insert('vehicleCatalog', {
      brand: 'Test', model: 'Stolen', normalizedKey: 'test__stolen', model3d: 'test-stolen', category: 'automobile', bodyType: 'Sedan',
      defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1, createdAt: Date.now(),
    }));
    const storageId = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(['listing-image'], { type: 'image/png' }));
      await ctx.db.insert('listingMediaUploads', {
        playerId: admin.playerId, storageId: id, contentType: 'image/png', size: 13, createdAt: Date.now(), cleanupAt: Date.now() + 60_000,
      });
      return id;
    });
    const { token } = await admin.client.mutation(api.vehicleModels.adminGenerateUploadUrl, { purpose: 'catalog_photo', targetKey: String(target) });
    expect(await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: true })).toBe(true);
    await t.mutation(internal.uploadSecurity.bindAdminPhotoUpload, { token, storageId, contentType: 'image/png' });
    await expect(admin.client.action(api.imageProcessing.verifyAdminImage, {
      token, storageId, purpose: 'catalog_photo', targetKey: String(target),
    })).rejects.toThrow('başka bir yükleme akışına');
  });

  it('binds admin photos on upload and cleans an abandoned photo after expiry', async () => {
    const t = convexTest(schema, modules);
    const admin = await createAdmin(t);
    const { uploadUrl, token } = await admin.client.mutation(api.vehicleModels.adminGenerateUploadUrl, {
      purpose: 'catalog_photo', targetKey: 'test-model',
    });
    expect(uploadUrl).toContain('/admin/photo-upload?token=');
    const path = new URL(uploadUrl);
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    const response = await t.fetch(path.pathname + path.search, {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: fakePng,
    });
    expect(response.status, await response.clone().text()).toBe(200);
    const { storageId } = await response.json() as { storageId: Id<'_storage'> };
    await t.run(async (ctx) => {
      const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
      expect(intent?.storageId).toBe(storageId);
      await ctx.db.patch(intent!._id, { expiresAt: Date.now() - 1 });
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', storageId)).toBeNull();
    });
  });

  it('drains more than 100 due cleanup rows while retaining a deferred retry', async () => {
    const t = convexTest(schema, modules);
    const { dueStorageIds, deferredStorageId } = await t.run(async (ctx) => {
      const now = Date.now();
      const dueStorageIds: Id<'_storage'>[] = [];
      for (let index = 0; index < 101; index += 1) {
        const storageId = await ctx.storage.store(new Blob([String(index)]));
        dueStorageIds.push(storageId);
        await ctx.db.insert('uploadCleanupQueue', { storageId, createdAt: now - 1 });
      }
      const deferredStorageId = await ctx.storage.store(new Blob(['deferred']));
      await ctx.db.insert('uploadCleanupQueue', { storageId: deferredStorageId, createdAt: now + 60_000 });
      return { dueStorageIds, deferredStorageId };
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', dueStorageIds[0]!)).toBeNull();
      expect(await ctx.db.system.get('_storage', dueStorageIds[100]!)).not.toBeNull();
      expect(await ctx.db.system.get('_storage', deferredStorageId)).not.toBeNull();
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', dueStorageIds[100]!)).toBeNull();
      expect(await ctx.db.system.get('_storage', deferredStorageId)).not.toBeNull();
      const deferred = await ctx.db.query('uploadCleanupQueue')
        .withIndex('by_storageId', (q) => q.eq('storageId', deferredStorageId)).unique();
      await ctx.db.patch(deferred!._id, { createdAt: Date.now() - 1 });
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', deferredStorageId)).toBeNull();
      expect(await ctx.db.query('uploadCleanupQueue').first()).toBeNull();
    });
  });

  it('bounds active listing lookup input and uses no unbounded fallback', async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.listings.activeByVehicleIds, { gameIds: Array.from({ length: 51 }, (_, index) => `vehicle-${index}`) }))
      .rejects.toThrow('50');
  });
});
