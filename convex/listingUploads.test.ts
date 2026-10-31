/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import { detectImageMagic, imageDimensionsValidationError, imageMetadataValidationError } from './lib/imagePolicy';
import { readPhotoWithinLimit } from './listingUploadHttp';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

async function createPlayer(t: ReturnType<typeof convexTest>, suffix: string) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${suffix}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: suffix,
    username: suffix.toLocaleLowerCase('en-US'),
    avatarInitials: suffix.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Sürücü',
    reputationRating: 5,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'default',
    unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
  }));
  return { userId, playerId, client: t.withIdentity({ subject: userId }) };
}

describe('listing media uploads', () => {
  it('exposes recovery state only to the upload owner', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'StateOwner');
    const outsider = await createPlayer(t, 'StateOutsider');
    const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    expect(await owner.client.query(api.listings.uploadState, { token })).toEqual({ verified: false, busy: false });
    expect(await outsider.client.query(api.listings.uploadState, { token })).toBeNull();
    await expect(t.query(api.listings.uploadState, { token })).rejects.toThrow();
    expect(await owner.client.query(api.listings.uploadState, { token: 'missing' })).toBeNull();
    await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: false });
    expect(await owner.client.query(api.listings.uploadState, { token })).toMatchObject({ busy: true });
    const storageId = await t.run(async ctx => {
      const id = await ctx.storage.store(new Blob(['image'], { type: 'image/png' }));
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', q => q.eq('token', token)).unique();
      await ctx.db.patch(intent!._id, { storageId: id, uploadingAt: undefined, usedAt: Date.now() });
      return id;
    });
    expect(await owner.client.query(api.listings.uploadState, { token })).toEqual({ storageId, verified: true, busy: false });
    expect(await outsider.client.query(api.listings.uploadState, { token })).toBeNull();
  });
  it('recovers a committed publish response without another listing or fee; rejects cross-account replay', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'RetryOwner');
    const attacker = await createPlayer(t, 'RetryAttacker');
    const storageId = await t.run(async (ctx) => {
      await ctx.db.insert('listingSellerStatsState', { key: 'global', ready: true, updatedAt: Date.now() });
      await ctx.db.insert('listingSellerStats', { sellerId: owner.playerId, activePersonalCount: 3, activeGalleryCount: 0, activeConsignmentCount: 0, updatedAt: Date.now() });
      await ctx.db.insert('vehicles', {
        gameId: 'retry-car', brand: 'Test', model: 'Car', trim: 'Base', year: 2026, mileage: 0,
        color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 100_000,
        lastSalePrice: 100_000, rarity: 'standard', ownerType: 'player', ownerId: owner.playerId,
        ownerName: 'RetryOwner', ownershipHistory: [], createdAt: 1,
      });
      const id = await ctx.storage.store(new Blob(['verified'], { type: 'image/jpeg' }));
      await ctx.db.insert('listingMediaUploads', { playerId: owner.playerId, storageId: id, contentType: 'image/jpeg', size: 8, createdAt: Date.now() });
      return id;
    });
    const args = { requestId: 'test-publish-request-0001', vehicleGameId: 'retry-car', title: 'Test Car', price: 100_000, location: 'İstanbul', mediaStorageIds: [storageId] };
    const [first, repeated] = await Promise.all([
      owner.client.mutation(api.listings.create, args),
      owner.client.mutation(api.listings.create, args),
    ]);
    expect(repeated).toBe(first);
    const balanceAfter = await t.run(async (ctx) => (await ctx.db.get(owner.playerId))!.balance);
    expect(balanceAfter).toBeLessThan(1_000_000);
    expect(await owner.client.mutation(api.listings.create, args)).toBe(first);
    await t.run(async (ctx) => {
      expect(await ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', 'retry-car').eq('status', 'active')).take(5)).toHaveLength(1);
      expect((await ctx.db.get(owner.playerId))!.balance).toBe(balanceAfter);
      const counts = await ctx.db.query('listingSellerStats').withIndex('by_seller', (q) => q.eq('sellerId', owner.playerId)).unique();
      expect(counts?.activePersonalCount).toBe(4);
    });
    await expect(attacker.client.mutation(api.listings.create, args)).rejects.toThrow();
    await expect(owner.client.mutation(api.listings.create, { ...args, requestId: 'different-request-0001' })).rejects.toThrow();
    await expect(owner.client.mutation(api.listings.create, { ...args, mediaStorageIds: [storageId, storageId] })).rejects.toThrow('birden fazla');
  });
  it('accepts supported images within the size limit', () => {
    expect(imageMetadataValidationError({ contentType: 'image/jpeg', size: 1_024 })).toBeNull();
    expect(imageMetadataValidationError({ contentType: 'image/png', size: 5 * 1024 * 1024 })).toBeNull();
  });

  it('rejects oversized images', () => {
    expect(imageMetadataValidationError({ contentType: 'image/webp', size: 5 * 1024 * 1024 + 1 })).toContain('5 MB');
    expect(imageDimensionsValidationError(8_193, 1)).toContain('8192');
    expect(imageDimensionsValidationError(8_000, 8_000)).toContain('piksel');
  });

  it('detects real image magic and rejects MIME spoof bytes', () => {
    expect(detectImageMagic(new Uint8Array([0xff, 0xd8, 0xff, 0x00]))).toBe('jpeg');
    expect(detectImageMagic(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(detectImageMagic(new TextEncoder().encode('not an image'))).toBeNull();
  });

  it('rejects another player trying to claim the upload intent', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'Owner');
    const attacker = await createPlayer(t, 'Attacker');
    const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['image'], { type: 'image/png' })));

    await expect(attacker.client.action(api.imageProcessing.verifyListingImage, { token, storageId })).rejects.toThrow('geçersiz');
  });

  it('rejects non-image files', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'FileOwner');
    const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['not an image'], { type: 'image/png' })));

    expect(await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: false })).toBe(true);
    await expect(t.mutation(internal.uploadSecurity.bindListingUpload, { token, storageId, contentType: 'application/pdf' })).rejects.toThrow('JPEG');
  });

  it('does not allow concurrent photo uploads with the same intent', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'SingleUpload');
    const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    expect(await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: false })).toBe(true);
    expect(await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: false })).toBe(false);
    await t.mutation(internal.uploadSecurity.releasePhotoUpload, { token, admin: false });
    expect(await t.mutation(internal.uploadSecurity.startPhotoUpload, { token, admin: false })).toBe(true);
  });

  it('enforces concurrent intent rate limit atomically', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'Limited');
    const now = Date.now();
    await t.run(async (ctx) => {
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('listingUploadIntents', { playerId: owner.playerId, token: `pending-${index}`, expiresAt: now + 60_000 });
      }
    });
    await expect(owner.client.mutation(api.listings.generateUploadUrl, {})).rejects.toThrow('eşzamanlı');
  });

  it('does not block listing or showcase uploads after the old daily quota', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'DailyLimit');
    await t.run(ctx => ctx.db.insert('listingUploadUsage', { playerId: owner.playerId, hourBucket: Math.floor(Date.now() / 3600000), count: 400 }));
    for (let i = 0; i < 60; i++) {
      const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
      await t.run(async ctx => {
        const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', q => q.eq('token', token)).unique();
        await ctx.db.patch(intent!._id, { usedAt: Date.now() });
      });
    }
    expect(await t.run(ctx => ctx.db.query('listingUploadUsage').first())).toMatchObject({ count: 400 });
  });

  it('binds HTTP-uploaded media to an intent and removes an abandoned file after expiry', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'BoundUpload');
    const { uploadUrl, token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    const response = await t.fetch(new URL(uploadUrl).pathname + new URL(uploadUrl).search, {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: fakePng,
    });
    expect(response.status, await response.clone().text()).toBe(200);
    const { storageId } = await response.json() as { storageId: string };
    await t.run(async (ctx) => {
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
      expect(intent?.storageId).toBe(storageId);
      await ctx.db.patch(intent!._id, { expiresAt: Date.now() - 1 });
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', storageId as never)).toBeNull();
    });
  });

  it('rejects an oversized streamed photo before storing it', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'OversizedStream');
    const { uploadUrl, token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const path = new URL(uploadUrl);
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1);
    oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const response = await t.fetch(path.pathname + path.search, {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: oversized,
    });
    expect(response.status).toBe(413);
    await t.run(async (ctx) => {
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
      expect(intent?.storageId).toBeUndefined();
      expect(intent?.uploadingAt).toBeUndefined();
    });
  });

  it('caps a streamed body even when content-length cannot be trusted', async () => {
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1);
    const request = new Request('https://example.invalid/upload', {
      method: 'POST', headers: { 'content-length': '1', 'content-type': 'image/png' }, body: oversized,
    });
    expect(await readPhotoWithinLimit(request, 'image/png')).toBeNull();
  });

  it('rejects a guessed upload token without writing storage', async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch('/listing/photo-upload?token=00000000-0000-4000-8000-000000000000', {
      method: 'POST', headers: { 'content-type': 'image/png' },
      body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    expect(response.status).toBe(400);
    await t.run(async (ctx) => {
      expect(await ctx.db.system.query('_storage').take(1)).toEqual([]);
    });
  });

  it('rejects a MIME spoof and releases the intent for a valid retry', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'SpoofedUpload');
    const { uploadUrl, token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const path = new URL(uploadUrl);
    const uploadPath = path.pathname + path.search;
    const rejected = await t.fetch(uploadPath, {
      method: 'POST', headers: { 'content-type': 'image/png' },
      body: new TextEncoder().encode('not an image'),
    });
    expect(rejected.status).toBe(415);
    const retried = await t.fetch(uploadPath, {
      method: 'POST', headers: { 'content-type': 'image/png' },
      body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
    });
    expect(retried.status, await retried.clone().text()).toBe(200);
    const { storageId } = await retried.json() as { storageId: string };
    await t.run(async (ctx) => {
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
      expect(intent?.storageId).toBe(storageId);
    });
  });

  it('rejects an expired intent before touching its uploaded storage object', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'Expired');
    const { token } = await owner.client.mutation(api.listings.generateUploadUrl, {});
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['image'], { type: 'image/png' })));
    await t.run(async (ctx) => {
      const intent = await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', token)).unique();
      await ctx.db.patch(intent!._id, { expiresAt: Date.now() - 1 });
    });
    await expect(owner.client.action(api.imageProcessing.verifyListingImage, { token, storageId })).rejects.toThrow('süresi dolmuş');
    await t.run(async (ctx) => {
      expect(await ctx.db.system.get('_storage', storageId)).not.toBeNull();
    });
  });

  it('cleans expired intents and unclaimed registered media in bounded batches', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'Cleanup');
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['old'], { type: 'image/png' })));
    await t.run(async (ctx) => {
      await ctx.db.insert('listingUploadIntents', { playerId: owner.playerId, token: 'expired', expiresAt: Date.now() - 1 });
      await ctx.db.insert('listingMediaUploads', {
        playerId: owner.playerId, storageId, contentType: 'image/png', size: 3, createdAt: Date.now() - 100_000, cleanupAt: Date.now() - 1,
      });
    });
    await t.mutation(internal.uploadSecurity.cleanupExpired, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.query('listingUploadIntents').withIndex('by_token', (q) => q.eq('token', 'expired')).unique()).toBeNull();
      expect(await ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', storageId)).unique()).toBeNull();
      expect(await ctx.db.system.get('_storage', storageId)).toBeNull();
    });
  });
});
