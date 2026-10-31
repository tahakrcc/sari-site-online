/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { albumMilestones, albumPriceVolume, VEHICLE_ALBUM_MODELS } from '../shared/vehicleAlbum';
import { grantAlbumPending } from './lib/vehicleAlbum';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';

const modules = import.meta.glob('./**/*.*s');

async function player(t: ReturnType<typeof convexTest>, username: string) {
  const userId = await t.run(ctx => ctx.db.insert('users', { email: `${username}@example.com` }));
  const playerId = await t.run(ctx => ctx.db.insert('players', {
    userId, role: 'player', displayName: username, username, avatarInitials: 'AL', city: 'İstanbul',
    balance: 100000, xp: 0, level: 1, levelTitle: 'Acemi', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [],
    achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [], createdAt: Date.now(),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

async function verifiedPhoto(t: ReturnType<typeof convexTest>, playerId: Id<'players'>) {
  return t.run(async ctx => {
    const storageId = await ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' }));
    await ctx.db.insert('listingMediaUploads', {
      playerId, storageId, contentType: 'image/jpeg', size: 5,
      createdAt: Date.now(), cleanupAt: Date.now() + 86400000,
    });
    return storageId;
  });
}

describe('vehicle photo album', () => {
  it('shows three price books while keeping the photo storage volume unchanged', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'three-books');
    const overview = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(overview.priceVolumes.map(volume => volume.volume)).toEqual([1, 2, 3]);
    expect(overview.priceVolumes.every(volume => volume.total > 0)).toBe(true);
    expect(overview.priceVolumes.reduce((sum, volume) => sum + volume.total, 0)).toBe(overview.total);
    expect(overview.models.every(model => model.volumeId === 'road-v1')).toBe(true);
    expect(overview.models.every(model => albumPriceVolume(model.baseMarketValue) >= 1)).toBe(true);
  });

  it('calculates each book percentage and milestones only from its own photos', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'independent-books');
    const firstVolume = VEHICLE_ALBUM_MODELS.filter(model => albumPriceVolume(model.baseMarketValue) === 1);
    await t.run(async ctx => {
      for (const model of firstVolume) await ctx.db.insert('vehicleAlbumEntries', {
        playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
        vehicleGameId: `first-${model.key}`, acquiredAt: 1, state: 'completed', completedAt: 2,
      });
    });
    const overview = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(overview.priceVolumes[0]).toMatchObject({ completed: firstVolume.length, total: firstVolume.length });
    expect(overview.priceVolumes[0].milestones.every(milestone => milestone.earned)).toBe(true);
    for (const volume of overview.priceVolumes.slice(1)) {
      expect(volume.completed).toBe(0);
      expect(volume.milestones.every(milestone => !milestone.earned)).toBe(true);
    }
  });

  it.each([1, 2, 3] as const)('unlocks only the Cilt %i frame at its own completion', async volume => {
    const t = convexTest(schema, modules);
    const owner = await player(t, `frame-volume-${volume}`);
    const eligible = VEHICLE_ALBUM_MODELS.filter(model => albumPriceVolume(model.baseMarketValue) === volume);
    const last = eligible[eligible.length - 1]!;
    await t.run(async ctx => {
      for (const model of eligible) await ctx.db.insert('vehicleAlbumEntries', {
        playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
        vehicleGameId: `frame-${model.key}`, acquiredAt: 1,
        state: model.key === last.key ? 'pending' : 'completed',
        completedAt: model.key === last.key ? undefined : 2,
      });
    });
    const storageId = await verifiedPhoto(t, owner.playerId);
    await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: last.key, storageId });
    const frames = await t.run(async ctx => (await ctx.db.get(owner.playerId))!.unlockedProfileFrames);
    const expectedFrame = volume === 1 ? 'album-collector' : `album-collector-v${volume}`;
    expect(frames).toContain(expectedFrame);
    for (const otherFrame of ['album-collector', 'album-collector-v2', 'album-collector-v3']) {
      if (otherFrame !== expectedFrame) expect(frames).not.toContain(otherFrame);
    }
  });

  it.each([2, 3] as const)('unlocks the Cilt %i badge when its price band reaches 25 percent', async volume => {
    const t = convexTest(schema, modules);
    const owner = await player(t, `price-band-${volume}`);
    const eligible = VEHICLE_ALBUM_MODELS.filter(model => albumPriceVolume(model.baseMarketValue) === volume);
    const count = albumMilestones(eligible.length)[0].count;
    const last = eligible[count - 1]!;
    await t.run(async ctx => {
      for (const model of eligible.slice(0, count)) await ctx.db.insert('vehicleAlbumEntries', {
        playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
        vehicleGameId: `price-${model.key}`, acquiredAt: 1,
        state: model.key === last.key ? 'pending' : 'completed',
        completedAt: model.key === last.key ? undefined : 2,
      });
    });
    const storageId = await verifiedPhoto(t, owner.playerId);
    const reward = `album-road-v${volume}-25`;
    const result = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: last.key, storageId });
    expect(result.unlocked).toContain(reward);
    const overview = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(overview.priceVolumes[volume - 1].milestones[0].earned).toBe(true);
    await owner.client.mutation(api.players.selectBadge, { badgeId: reward });
  });
  it('opens on a real sale but not an administrative ownership change', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'owner');
    const model = VEHICLE_ALBUM_MODELS[0];
    await t.run(async ctx => {
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'trade-car', brand: model.brand, model: model.model, model3d: model.key,
        trim: 'Base', year: 2026, mileage: 0, color: 'black', colorName: 'Siyah',
        fuel: 'Benzin', transmission: 'Otomatik', marketValue: 100000,
        lastSalePrice: 100000, rarity: 'standard', ownerType: 'system', ownerId: 'market',
        ownerName: 'Sistem', ownershipHistory: [], createdAt: 1,
      });
      const vehicle = (await ctx.db.get(vehicleId))!;
      await recordOwnershipTransition(ctx, { vehicle, eventKey: 'admin-1', ownerType: 'player',
        ownerId: owner.playerId, ownerName: 'owner', acquiredAt: 10, acquiredPrice: 0, source: 'admin' });
      expect(await ctx.db.query('vehicleAlbumEntries').first()).toBeNull();
      await recordOwnershipTransition(ctx, { vehicle, eventKey: 'sale-1', ownerType: 'player',
        ownerId: owner.playerId, ownerName: 'owner', acquiredAt: 20, acquiredPrice: 100000, source: 'sale' });
      expect((await ctx.db.query('vehicleAlbumEntries').first())?.modelKey).toBe(model.key);
    });
  });
  it('opens one pending slot for repeat ownership of the same eligible model', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'owner');
    const model = VEHICLE_ALBUM_MODELS[0];
    await t.run(async ctx => {
      await grantAlbumPending(ctx, { gameId: 'one', brand: model.brand, model: model.model, model3d: model.key }, owner.playerId, 1);
      await grantAlbumPending(ctx, { gameId: 'two', brand: model.brand, model: model.model, model3d: model.key }, owner.playerId, 2);
    });
    const overview = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(overview.pending).toBe(1);
    expect(overview.completed).toBe(0);
    expect(overview.models.find(item => item.key === model.key)?.acquiredAt).toBe(1);
  });

  it('keeps existing added models in Cilt I without changing the original reward thresholds', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'new-model-owner');
    await t.run(async ctx => {
      await ctx.db.insert('vehicleCatalog', {
        brand: 'Yeni Marka', model: 'Yeni Model', model3d: 'yeni-marka-yeni-model',
        category: 'automobile', bodyType: 'sedan', defaultFuel: 'Benzin',
        defaultTransmission: 'Otomatik', baseMarketValue: 250000, createdAt: 1,
      });
    });
    const before = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(before.total).toBe(VEHICLE_ALBUM_MODELS.length + 1);
    expect(before.milestoneTotal).toBe(VEHICLE_ALBUM_MODELS.length);
    expect(before.expansion).toMatchObject({ total: 0, pending: 0, completed: 0 });
    await t.run(async ctx => {
      await grantAlbumPending(ctx, { gameId: 'new-one', brand: 'Yeni Marka', model: 'Yeni Model', model3d: 'yeni-marka-yeni-model' }, owner.playerId, 10);
      await grantAlbumPending(ctx, { gameId: 'new-two', brand: 'Yeni Marka', model: 'Yeni Model', model3d: 'yeni-marka-yeni-model' }, owner.playerId, 20);
    });
    expect(await owner.client.query(api.vehicleAlbum.pendingCount, {})).toBe(1);
    const pending = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(pending.models[pending.models.length - 1]).toMatchObject({ key: 'yeni-marka-yeni-model', volumeId: 'road-expansion', state: 'pending', acquiredAt: 10 });
    const storageId = await verifiedPhoto(t, owner.playerId);
    const captured = await owner.client.mutation(api.vehicleAlbum.completePhoto, {
      modelKey: 'yeni-marka-yeni-model', volumeId: 'road-v1', storageId,
    });
    expect(captured).toEqual({ completed: 1, newlyCompleted: true, unlocked: [] });
    const after = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(after).toMatchObject({ total: VEHICLE_ALBUM_MODELS.length + 1, completed: 1, pending: 0, milestoneCompleted: 0 });
    expect(after.milestones.every(item => !item.earned)).toBe(true);
    expect(after.expansion).toMatchObject({ total: 0, pending: 0, completed: 0 });
    expect(after.models[after.models.length - 1]?.photoUrl).toBeTruthy();
    expect(await owner.client.query(api.vehicleAlbum.pendingCount, {})).toBe(0);
  });

  it('puts newly marked catalog models into Cilt II and keeps Cilt I unchanged', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'second-volume-owner');
    await t.run(ctx => ctx.db.insert('vehicleCatalog', {
      brand: 'Yeni Marka', model: 'Gelecek Model', model3d: 'gelecek-model', albumVolume: 'road-v2',
      category: 'automobile', bodyType: 'sedan', defaultFuel: 'Benzin',
      defaultTransmission: 'Otomatik', baseMarketValue: 250000, createdAt: 2,
    }));
    await t.run(ctx => grantAlbumPending(ctx, {
      gameId: 'future-car', brand: 'Yeni Marka', model: 'Gelecek Model', model3d: 'gelecek-model',
    }, owner.playerId, 10));
    const before = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(before).toMatchObject({ total: VEHICLE_ALBUM_MODELS.length, completed: 0, pending: 0, milestoneCompleted: 0 });
    expect(before.expansion.models[0]).toMatchObject({ key: 'gelecek-model', volumeId: 'road-v2', state: 'pending' });
    const storageId = await verifiedPhoto(t, owner.playerId);
    expect(await owner.client.mutation(api.vehicleAlbum.completePhoto, {
      modelKey: 'gelecek-model', volumeId: 'road-expansion', storageId,
    })).toEqual({ completed: 1, newlyCompleted: true, unlocked: [] });
    const after = await owner.client.query(api.vehicleAlbum.overview, {});
    expect(after.expansion).toMatchObject({ total: 1, pending: 0, completed: 1 });
    expect(after.milestones.every(item => !item.earned)).toBe(true);
  });

  it('claims a verified owner photo once and never grants duplicate progress', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'owner');
    const other = await player(t, 'other');
    const model = VEHICLE_ALBUM_MODELS[0];
    await t.run(ctx => grantAlbumPending(ctx, { gameId: 'one', brand: model.brand, model: model.model, model3d: model.key }, owner.playerId, 1));
    const storageId = await verifiedPhoto(t, owner.playerId);
    await expect(other.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: model.key, storageId })).rejects.toThrow('çekim hakkınız');
    const first = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: model.key, storageId });
    const second = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: model.key, storageId });
    expect(first).toMatchObject({ completed: 1, newlyCompleted: true });
    expect(second).toMatchObject({ completed: 1, newlyCompleted: false, unlocked: [] });
    expect((await owner.client.query(api.vehicleAlbum.overview, {})).models.find(item => item.key === model.key)?.photoUrl).toBeTruthy();
  });

  it('rejects another player photo and a photo already claimed elsewhere', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'owner');
    const other = await player(t, 'other');
    const model = VEHICLE_ALBUM_MODELS[0];
    await t.run(ctx => grantAlbumPending(ctx, { gameId: 'one', brand: model.brand, model: model.model, model3d: model.key }, owner.playerId, 1));
    const foreignPhoto = await verifiedPhoto(t, other.playerId);
    await expect(owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: model.key, storageId: foreignPhoto })).rejects.toThrow('doğrulanamadı');
    const ownPhoto = await verifiedPhoto(t, owner.playerId);
    await t.run(async ctx => {
      const row = await ctx.db.query('listingMediaUploads').withIndex('by_storage', q => q.eq('storageId', ownPhoto)).unique();
      if (row) await ctx.db.patch(row._id, { claimedAt: Date.now() });
    });
    await expect(owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: model.key, storageId: ownPhoto })).rejects.toThrow('doğrulanamadı');
  });

  it.each([25, 50, 75])('unlocks an equippable album badge at %i percent', async percent => {
    const t = convexTest(schema, modules);
    const owner = await player(t, `album-${percent}`);
    const firstVolume = VEHICLE_ALBUM_MODELS.filter(model => albumPriceVolume(model.baseMarketValue) === 1);
    const count = Math.ceil(firstVolume.length * percent / 100);
    const models = firstVolume.slice(0, count);
    const last = models[count - 1]!;
    const badgeId = `album-road-v1-${percent}`;
    await t.run(async ctx => {
      for (const model of models) {
        await ctx.db.insert('vehicleAlbumEntries', {
          playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
          vehicleGameId: `car-${model.key}`, acquiredAt: 1,
          state: model.key === last.key ? 'pending' : 'completed',
          completedAt: model.key === last.key ? undefined : 2,
        });
      }
    });
    await expect(owner.client.mutation(api.players.selectBadge, { badgeId })).rejects.toThrow('henüz açılmadı');
    const storageId = await verifiedPhoto(t, owner.playerId);
    const result = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: last.key, storageId });
    expect(result.unlocked).toContain(badgeId);
    await owner.client.mutation(api.players.selectBadge, { badgeId });
    await t.run(async ctx => {
      expect((await ctx.db.get(owner.playerId))?.equippedBadgeId).toBe(badgeId);
    });
  });

  it('unlocks the final badge and frame exactly once at full completion', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'collector');
    const firstVolume = VEHICLE_ALBUM_MODELS.filter(model => albumPriceVolume(model.baseMarketValue) === 1);
    const last = firstVolume[firstVolume.length - 1]!;
    await t.run(async ctx => {
      for (const model of firstVolume) {
        await ctx.db.insert('vehicleAlbumEntries', {
          playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
          vehicleGameId: `car-${model.key}`, acquiredAt: 1,
          state: model.key === last.key ? 'pending' : 'completed',
          completedAt: model.key === last.key ? undefined : 2,
        });
      }
    });
    const storageId = await verifiedPhoto(t, owner.playerId);
    const result = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: last.key, storageId });
    expect(result.completed).toBe(firstVolume.length);
    expect(result.unlocked).toContain('album-road-v1');
    await t.run(async ctx => {
      const doc = await ctx.db.get(owner.playerId);
      expect(doc?.unlockedProfileFrames).toContain('album-collector');
      expect(doc?.achievements.filter(item => item.id === 'album-road-v1')).toHaveLength(1);
    });
    await owner.client.mutation(api.players.selectFrame, { frame: 'album-collector' });
    await owner.client.mutation(api.players.selectBadge, { badgeId: 'album-road-v1' });
    await t.run(async ctx => {
      const doc = await ctx.db.get(owner.playerId);
      expect(doc?.profileFrame).toBe('album-collector');
      expect(doc?.equippedBadgeId).toBe('album-road-v1');
    });
    const retry = await owner.client.mutation(api.vehicleAlbum.completePhoto, { modelKey: last.key, storageId });
    expect(retry.unlocked).toEqual([]);
  });

  it('removes album rows and photo storage during account deletion', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'departing');
    const model = VEHICLE_ALBUM_MODELS[0];
    const storageId = await verifiedPhoto(t, owner.playerId);
    const jobId = await t.run(async ctx => {
      await ctx.db.insert('vehicleAlbumEntries', {
        playerId: owner.playerId, volumeId: 'road-v1', modelKey: model.key,
        vehicleGameId: 'departing-car', acquiredAt: 1, state: 'completed',
        completedAt: 2, photoStorageId: storageId,
      });
      const doc = (await ctx.db.get(owner.playerId))!;
      return ctx.db.insert('accountDeletionJobs', {
        userId: doc.userId, playerId: owner.playerId, status: 'running', phase: 'vehicleAlbum',
        createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:album-test',
      });
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.run(async ctx => {
      expect(await ctx.db.query('vehicleAlbumEntries').first()).toBeNull();
      expect((await ctx.db.get(jobId))?.phase).toBe('mediaUploads');
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.run(async ctx => {
      expect(await ctx.db.query('listingMediaUploads').first()).toBeNull();
      expect(await ctx.db.system.get('_storage', storageId)).toBeNull();
    });
  });
});
