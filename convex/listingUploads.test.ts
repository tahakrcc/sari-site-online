/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import { detectImageMagic, imageDimensionsValidationError, imageMetadataValidationError } from './lib/imagePolicy';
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

    await expect(owner.client.action(api.imageProcessing.verifyListingImage, { token, storageId })).rejects.toThrow('JPEG');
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

  it('allows unlimited completed uploads without a rolling daily quota', async () => {
    const t = convexTest(schema, modules);
    const owner = await createPlayer(t, 'NoDailyLimit');
    const now = Date.now();
    await t.run(async (ctx) => {
      for (let index = 0; index < 120; index += 1) {
        await ctx.db.insert('listingUploadIntents', {
          playerId: owner.playerId,
          token: `completed-${index}`,
          expiresAt: now + 60_000,
          usedAt: now,
        });
      }
    });
    await expect(owner.client.mutation(api.listings.generateUploadUrl, {})).resolves.toMatchObject({
      token: expect.any(String),
      uploadUrl: expect.any(String),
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
