/// <reference types="vite/client" />
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';

import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const backfillRef = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; updated: number; isDone: boolean }
>('migrations/backfillVehicleEventPlayers:run');

test('eski olayları olay tarihindeki oyuncu sahibine bağlar', async () => {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert('users', {}));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: 'Eski Sahip',
    username: 'eski_sahip',
    city: 'İstanbul',
    balance: 0,
    xp: 0,
    level: 1,
    levelTitle: 'Çırak',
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
    avatarInitials: 'ES',
    createdAt: 1,
  }));
  const eventId = await t.run(async (ctx) => {
    await ctx.db.insert('vehicles', {
      gameId: 'SSO-OLD-EVENT',
      brand: 'Test',
      model: 'Geçmiş',
      trim: 'Base',
      year: 2020,
      mileage: 10,
      color: 'Black',
      colorName: 'Siyah',
      fuel: 'Benzin',
      transmission: 'Otomatik',
      marketValue: 100_000,
      lastSalePrice: 30_000,
      rarity: 'common',
      ownerType: 'system',
      ownerId: 'system-scrap',
      ownerName: 'Hurdalık',
      ownershipHistory: [
        { id: 'p1', ownerType: 'player', ownerId: playerId, ownerName: 'Eski Sahip', acquiredAt: 10, acquiredPrice: 100_000, releasedAt: 30 },
        { id: 's1', ownerType: 'system', ownerId: 'system-scrap', ownerName: 'Hurdalık', acquiredAt: 30, acquiredPrice: 30_000 },
      ],
      createdAt: 10,
    });
    return await ctx.db.insert('vehicleEvents', {
      vehicleGameId: 'SSO-OLD-EVENT',
      type: 'accident',
      title: 'Eski kaza',
      description: 'Eski kayıt',
      createdAt: 20,
    });
  });

  expect(await t.mutation(backfillRef, {})).toMatchObject({ scanned: 1, updated: 1, isDone: true });
  expect((await t.run((ctx) => ctx.db.get(eventId)))?.playerId).toBe(playerId);
  expect(await t.mutation(backfillRef, {})).toMatchObject({ scanned: 1, updated: 0, isDone: true });
});
