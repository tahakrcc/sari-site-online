import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function player(userId: Id<'users'>, role: 'admin' | 'player') {
  return {
    userId, username: role, displayName: role, avatarInitials: 'AD', avatarStyle: 'driver', unlockedAvatarStyles: ['driver'],
    city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0,
    totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
    unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], locale: 'tr' as const, tutorialVersion: 1,
    tutorialCompletedSteps: [], role, createdAt: Date.now(),
  };
}

describe('admin vehicle catalog', () => {
  it('requires admin, prevents duplicates, supports edit and archives an unused model file for old quiz sessions', async () => {
    const t = convexTest(schema, modules);
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'admin' }));
    const playerUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'player' }));
    const adminSessionId = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', player(adminUserId, 'admin'));
      await ctx.db.insert('players', player(playerUserId, 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      return sessionId;
    });
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['glb'], { type: 'model/gltf-binary' })));
    await t.run((ctx) => ctx.db.insert('vehicleModels', {
      slug: 'test-car', storageId, originalSize: 10, optimizedSize: 3,
      optimization: 'gltf-transform:webp-1024:no-draco', updatedAt: Date.now(),
    }));
    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });
    const regular = t.withIdentity({ subject: playerUserId });
    const draft = {
      brand: 'Test', model: 'Car', model3d: 'test-car', category: 'automobile', bodyType: 'Sedan',
      defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000,
    };

    await expect(regular.mutation(api.catalog.addModel, draft)).rejects.toThrow('admin');
    const id = await admin.mutation(api.catalog.addModel, draft);
    const album = await regular.query(api.vehicleAlbum.overview, {});
    expect(album.total).toBe(59);
    expect(album.expansion.models).toMatchObject([{ key: 'test-car', volumeId: 'road-v2', state: 'locked' }]);
    await expect(admin.mutation(api.catalog.addModel, { ...draft, brand: 'test', model: 'car' })).rejects.toThrow('zaten');
    await admin.mutation(api.catalog.addModel, { ...draft, id, model: 'Car Plus', baseMarketValue: 1_200_000 });

    const rows = await admin.query(api.catalog.listPaged, {
      paginationOpts: { cursor: null, numItems: 20 },
    });
    expect(rows.page).toHaveLength(1);
    expect(rows.page[0]).toMatchObject({ model: 'Car Plus', optimizedSize: 3, optimization: 'gltf-transform:webp-1024:no-draco' });

    const albumEntryId = await t.run(async ctx => {
      const albumOwner = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', playerUserId)).unique();
      if (!albumOwner) throw new Error('Test oyuncusu bulunamadı.');
      return ctx.db.insert('vehicleAlbumEntries', {
        playerId: albumOwner._id, volumeId: 'road-v2', modelKey: 'test-car',
        vehicleGameId: 'album-car', acquiredAt: 1, state: 'pending',
      });
    });
    await expect(admin.mutation(api.catalog.removeModel, { id })).rejects.toThrow('Albümde kazanılmış model');
    const alternateModelId = await t.run(ctx => ctx.db.insert('vehicleModels', {
      slug: 'test-car-alt', storageId, originalSize: 10, optimizedSize: 3,
      optimization: 'gltf-transform:webp-1024:no-draco', updatedAt: Date.now(),
    }));
    await expect(admin.mutation(api.catalog.addModel, { ...draft, id, model: 'Car Plus', model3d: 'test-car-alt' }))
      .rejects.toThrow('Albümde kazanılmış model');
    await t.run(async ctx => { await ctx.db.delete(albumEntryId); await ctx.db.delete(alternateModelId); });

    await expect(admin.mutation(api.catalog.removeModel, { id })).resolves.toEqual({ removed: true, modelFileRemoved: false });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('vehicleCatalog').collect()).toHaveLength(0);
      expect(await ctx.db.query('vehicleModels').collect()).toHaveLength(0);
      expect(await ctx.db.system.get('_storage', storageId)).not.toBeNull();
      expect(await ctx.db.query('vehicleModelVersions').withIndex('by_storageId', q => q.eq('storageId', storageId)).first()).not.toBeNull();
    });
  });

  it('pages through more than 500 catalog and model records and resolves one model source', async () => {
    const t = convexTest(schema, modules);
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'scale-admin' }));
    const adminSessionId = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', player(adminUserId, 'admin'));
      const sessionId = await ctx.db.insert('authSessions', {
        userId: adminUserId,
        expirationTime: Date.now() + 86_400_000,
      });
      await ctx.db.insert('adminWebSessions', {
        playerId: adminPlayerId,
        authSessionId: sessionId,
        verifiedAt: Date.now(),
        verifiedUntil: Date.now() + 86_400_000,
      });
      return sessionId;
    });
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(['glb'], { type: 'model/gltf-binary' })));
    await t.run(async (ctx) => {
      for (let index = 0; index < 521; index += 1) {
        const suffix = String(index).padStart(3, '0');
        const slug = `scale-model-${suffix}`;
        await ctx.db.insert('vehicleModels', { slug, storageId, updatedAt: 1_000 + index });
        await ctx.db.insert('vehicleCatalog', {
          brand: `Brand ${suffix}`,
          model: `Model ${suffix}`,
          normalizedKey: `brand ${suffix}__model ${suffix}`,
          model3d: slug,
          category: 'automobile',
          bodyType: 'Sedan',
          defaultFuel: 'Benzin',
          defaultTransmission: 'Otomatik',
          baseMarketValue: 1_000_000 + index,
          createdAt: 1_000 + index,
        });
      }
    });
    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });

    let catalogCursor: string | null = null;
    const catalogIds = new Set<string>();
    do {
      const result: {
        page: Array<{ id: Id<'vehicleCatalog'> }>;
        isDone: boolean;
        continueCursor: string;
      } = await admin.query(api.catalog.listPaged, {
        paginationOpts: { cursor: catalogCursor, numItems: 73 },
      });
      result.page.forEach((row) => catalogIds.add(row.id));
      catalogCursor = result.isDone ? null : result.continueCursor;
      if (result.isDone) break;
    } while (catalogCursor);
    expect(catalogIds.size).toBe(521);
    await expect(admin.query(api.catalog.list, {})).resolves.toHaveLength(500);

    let photoCursor: string | null = null;
    let photoRows = 0;
    do {
      const result: {
        page: Array<{ id: Id<'vehicleCatalog'> }>;
        isDone: boolean;
        continueCursor: string;
      } = await admin.query(api.catalog.listForPhotosPaged, {
        paginationOpts: { cursor: photoCursor, numItems: 79 },
        onlyMissing: true,
      });
      photoRows += result.page.length;
      photoCursor = result.isDone ? null : result.continueCursor;
      if (result.isDone) break;
    } while (photoCursor);
    expect(photoRows).toBe(521);
    await expect(admin.query(api.catalog.listForPhotos, {})).resolves.toHaveLength(500);

    const catalogSearch = await admin.query(api.catalog.listPaged, {
      paginationOpts: { cursor: null, numItems: 20 },
      search: '520',
    });
    expect(catalogSearch.page).toHaveLength(1);
    expect(catalogSearch.page[0]?.model3d).toBe('scale-model-520');

    let modelCursor: string | null = null;
    const slugs = new Set<string>();
    do {
      const result: {
        page: Array<{ slug: string }>;
        isDone: boolean;
        continueCursor: string;
      } = await admin.query(api.vehicleModels.listPaged, {
        paginationOpts: { cursor: modelCursor, numItems: 73 },
      });
      result.page.forEach((row) => slugs.add(row.slug));
      modelCursor = result.isDone ? null : result.continueCursor;
      if (result.isDone) break;
    } while (modelCursor);
    expect(slugs.size).toBe(521);
    expect(slugs.has('scale-model-520')).toBe(true);
    await expect(t.query(api.vehicleModels.getAll, {})).resolves.toHaveLength(500);

    const modelSearch = await admin.query(api.vehicleModels.listPaged, {
      paginationOpts: { cursor: null, numItems: 20 },
      search: 'scale-model-520',
    });
    expect(modelSearch.page.map((row) => row.slug)).toContain('scale-model-520');

    await expect(t.query(api.vehicleModels.getSource, { slug: ' SCALE-MODEL-520 ' }))
      .resolves.toMatchObject({ slug: 'scale-model-520', updatedAt: 1_520 });
  });
});
