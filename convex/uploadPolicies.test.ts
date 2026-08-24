/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { validateGlbContainer, validateGltfComplexity, validateGltfTextureDimensions } from './lib/vehicleModelPolicy';

const modules = import.meta.glob('./**/*.*s');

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
    await ctx.db.insert('adminMfaCredentials', { playerId, encryptedSecret: 'test', recoveryCodeHashes: [], enabledAt: Date.now(), updatedAt: Date.now() });
    await ctx.db.insert('adminMfaSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000, method: 'totp' });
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
    await expect(admin.client.action(api.imageProcessing.verifyAdminImage, {
      token, storageId, purpose: 'catalog_photo', targetKey: String(target),
    })).rejects.toThrow('başka bir yükleme akışına');
  });

  it('bounds active listing lookup input and uses no unbounded fallback', async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.listings.activeByVehicleIds, { gameIds: Array.from({ length: 51 }, (_, index) => `vehicle-${index}`) }))
      .rejects.toThrow('50');
  });
});
