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
  it('requires admin, prevents duplicates, supports edit and safely removes an unused model file', async () => {
    const t = convexTest(schema, modules);
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'admin' }));
    const playerUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'player' }));
    const adminSessionId = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', player(adminUserId, 'admin'));
      await ctx.db.insert('players', player(playerUserId, 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminMfaCredentials', { playerId: adminPlayerId, encryptedSecret: 'test', recoveryCodeHashes: [], enabledAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert('adminMfaSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000, method: 'totp' });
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
    await expect(admin.mutation(api.catalog.addModel, { ...draft, brand: 'test', model: 'car' })).rejects.toThrow('zaten');
    await admin.mutation(api.catalog.addModel, { ...draft, id, model: 'Car Plus', baseMarketValue: 1_200_000 });

    const rows = await admin.query(api.catalog.list, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ model: 'Car Plus', optimizedSize: 3, optimization: 'gltf-transform:webp-1024:no-draco' });

    await expect(admin.mutation(api.catalog.removeModel, { id })).resolves.toEqual({ removed: true, modelFileRemoved: true });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('vehicleCatalog').collect()).toHaveLength(0);
      expect(await ctx.db.query('vehicleModels').collect()).toHaveLength(0);
      expect(await ctx.db.system.get('_storage', storageId)).toBeNull();
    });
  });
});
