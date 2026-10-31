/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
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


async function setup() {
  const t = convexTest(schema, modules);
  const owner = await createPlayer(t, 'Owner');
  const other = await createPlayer(t, 'Other');
  const vehicleId = await t.run(ctx => ctx.db.insert('vehicles', {
    gameId: 'showcase-car', brand: 'Test', model: 'Car', trim: 'Base', year: 2026, mileage: 0,
    color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 100_000,
    lastSalePrice: 100_000, rarity: 'standard', ownerType: 'player', ownerId: owner.playerId,
    ownerName: 'Owner', ownershipHistory: [], createdAt: 1,
  }));
  const storageId = await t.run(async ctx => {
    const id = await ctx.storage.store(new Blob(['verified'], { type: 'image/jpeg' }));
    await ctx.db.insert('listingMediaUploads', { playerId: owner.playerId, storageId: id, contentType: 'image/jpeg', size: 8, createdAt: Date.now(), cleanupAt: Date.now() + 86400000 });
    return id;
  });
  return { t, owner, other, vehicleId, storageId, args: { vehicleGameId: 'showcase-car', storageId, addToShowcase: true } };
}

describe('atomic showcase photo save', () => {
  it('saves photo and selection together and tolerates a lost response retry', async () => {
    const { t, owner, vehicleId, storageId, args } = await setup();
    await owner.client.mutation(api.vehicles.setShowcasePhoto, args);
    await owner.client.mutation(api.vehicles.setShowcasePhoto, args);
    await t.run(async ctx => {
      expect((await ctx.db.get(vehicleId))?.showcasePhotoStorageId).toBe(storageId);
      expect((await ctx.db.get(owner.playerId))?.showcaseVehicleIds).toEqual(['showcase-car']);
      const upload = await ctx.db.query('listingMediaUploads').first();
      expect(upload?.storageId).toBe(storageId);
      expect(upload?.cleanupAt).toBeUndefined();
      expect(upload?.claimedAt).toBeDefined();
      expect(await ctx.storage.get(storageId)).not.toBeNull();
    });
  });
  it('leaves photo unclaimed and vehicle unchanged when the showcase is full', async () => {
    const { t, owner, vehicleId, args } = await setup();
    await t.run(ctx => ctx.db.patch(owner.playerId, { showcaseVehicleIds: ['a', 'b', 'c'] }));
    await expect(owner.client.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow('en fazla');
    await t.run(async ctx => {
      expect((await ctx.db.get(vehicleId))?.showcasePhotoStorageId).toBeUndefined();
      expect((await ctx.db.query('listingMediaUploads').first())?.claimedAt).toBeUndefined();
    });
    await t.run(ctx => ctx.db.patch(owner.playerId, { showcaseVehicleIds: ['a', 'b'] }));
    await owner.client.mutation(api.vehicles.setShowcasePhoto, args);
    expect(await t.run(async ctx => (await ctx.db.get(owner.playerId))?.showcaseVehicleIds)).toEqual(['a', 'b', 'showcase-car']);
  });
  it('replaces a selected car photo at capacity and deletes only its old file', async () => {
    const { t, owner, vehicleId, storageId, args } = await setup();
    await owner.client.mutation(api.vehicles.setShowcasePhoto, args);
    await t.run(ctx => ctx.db.patch(owner.playerId, { showcaseVehicleIds: ['a', 'b', 'showcase-car'] }));
    const replacement = await t.run(async ctx => {
      const id = await ctx.storage.store(new Blob(['new'], { type: 'image/jpeg' }));
      await ctx.db.insert('listingMediaUploads', { playerId: owner.playerId, storageId: id, contentType: 'image/jpeg', size: 3, createdAt: Date.now() });
      return id;
    });
    await owner.client.mutation(api.vehicles.setShowcasePhoto, { ...args, storageId: replacement });
    await owner.client.mutation(api.vehicles.setShowcasePhoto, { ...args, storageId: replacement });
    await t.run(async ctx => {
      expect((await ctx.db.get(vehicleId))?.showcasePhotoStorageId).toBe(replacement);
      expect(await ctx.storage.get(storageId)).toBeNull();
      expect(await ctx.storage.get(replacement)).not.toBeNull();
      expect((await ctx.db.get(owner.playerId))?.showcaseVehicleIds).toEqual(['a', 'b', 'showcase-car']);
    });
    await expect(owner.client.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow('doğrulanamadı');
  });
  it('rejects anonymous, foreign-owner and foreign-photo requests', async () => {
    const { t, owner, other, vehicleId, args } = await setup();
    await expect(t.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow();
    await expect(other.client.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow('sahip');
    await t.run(ctx => ctx.db.patch(vehicleId, { ownerId: other.playerId }));
    await expect(other.client.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow('doğrulanamadı');
    await expect(owner.client.mutation(api.vehicles.setShowcasePhoto, args)).rejects.toThrow('sahip');
  });
  it('does not re-add an already removed vehicle when removal is retried', async () => {
    const { t, owner, args } = await setup();
    await owner.client.mutation(api.vehicles.setShowcasePhoto, args);
    const remove = { vehicleGameId: args.vehicleGameId, selected: false };
    expect(await owner.client.mutation(api.players.toggleShowcase, remove)).toBe(false);
    expect(await owner.client.mutation(api.players.toggleShowcase, remove)).toBe(false);
    expect(await t.run(async ctx => (await ctx.db.get(owner.playerId))?.showcaseVehicleIds)).toEqual([]);
  });
});
