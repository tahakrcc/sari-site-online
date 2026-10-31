/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, test } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const lifecycleStartRef = makeFunctionReference<'mutation', {}, Id<'vehicleLifecycleBackfillJobs'>>(
  'migrations/backfillVehicleLifecycle:start',
);

function playerDocument(userId: Id<'users'>) {
  return {
    userId,
    role: 'player' as const,
    displayName: 'Özet Oyuncusu',
    username: 'ownership_summary_player',
    avatarInitials: 'ÖO',
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: 1_700_000_000_000,
  };
}

function vehicleDocument(gameId: string, playerId: Id<'players'>, archived = false) {
  return {
    gameId,
    brand: 'Aurin',
    model: 'Scale',
    trim: 'Base',
    year: 2025,
    mileage: 0,
    color: 'black',
    colorName: 'Siyah',
    fuel: 'Benzin',
    transmission: 'Otomatik',
    marketValue: 1_000_000,
    lastSalePrice: 1_000_000,
    rarity: 'standard',
    ownerType: 'player' as const,
    ownerId: playerId,
    ownerName: 'Özet Oyuncusu',
    deletionArchiveState: archived ? 'grace' as const : undefined,
    ownershipHistory: [],
    createdAt: 1_700_000_000_000,
  };
}

describe('vehicle ownership summary', () => {
  test('admin_tk can keep buying after ordinary garage limit while other admins cannot', async () => {
    const t = convexTest(schema, modules);
    const { ownerUserId, otherUserId } = await t.run(async ctx => {
      const ownerUserId = await ctx.db.insert('users', {});
      const ownerPlayerId = await ctx.db.insert('players', {
        ...playerDocument(ownerUserId), role: 'owner', username: 'admin_tk',
      });
      await ctx.db.insert('vehicleOwnershipSummaries', {
        playerId: ownerPlayerId, activeOwnedCount: 500, activeListedCount: 0, updatedAt: Date.now(),
      });
      const otherUserId = await ctx.db.insert('users', {});
      const otherPlayerId = await ctx.db.insert('players', {
        ...playerDocument(otherUserId), role: 'admin', username: 'another_admin',
      });
      await ctx.db.insert('vehicleOwnershipSummaries', {
        playerId: otherPlayerId, activeOwnedCount: 12, activeListedCount: 0, updatedAt: Date.now(),
      });
      return { ownerUserId, otherUserId };
    });
    await expect(t.withIdentity({ subject: ownerUserId }).query(api.vehicleOwnership.capacity, {}))
      .resolves.toEqual({ used: 500, limit: Number.MAX_SAFE_INTEGER, full: false });
    await expect(t.withIdentity({ subject: otherUserId }).query(api.vehicleOwnership.capacity, {}))
      .resolves.toEqual({ used: 12, limit: 12, full: true });
  });

  test('owner legacy garage is not blocked while its counter is being prepared', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        ...playerDocument(userId), role: 'owner', username: 'admin_tk',
      });
      for (let index = 0; index < 65; index += 1) {
        await ctx.db.insert('vehicles', vehicleDocument(`OWNER-${index}`, playerId));
      }
      return userId;
    });
    await expect(t.withIdentity({ subject: userId }).query(api.vehicleOwnership.capacity, {}))
      .resolves.toMatchObject({ limit: Number.MAX_SAFE_INTEGER, full: false });
  });
  test('large legacy accounts require counters, then exclude listed cars at any size', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      for (let index = 0; index < 65; index += 1) {
        await ctx.db.insert('vehicles', vehicleDocument(`LEGACY-${index}`, playerId));
      }
      return { userId, playerId };
    });
    const client = t.withIdentity({ subject: userId });
    await expect(client.query(api.vehicleOwnership.capacity, {})).rejects.toThrow('Garaj sayacı güncelleniyor');
    await t.run(ctx => ctx.db.insert('vehicleOwnershipSummaries', {
      playerId, activeOwnedCount: 1001, activeListedCount: 990, updatedAt: Date.now(),
    }));
    await expect(client.query(api.vehicleOwnership.capacity, {})).resolves.toEqual({ used: 11, limit: 12, full: false });
  });

  test('small legacy accounts use materialized listing state without consuming a garage slot', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicles', {
          ...vehicleDocument(`SMALL-${index}`, playerId),
          availabilityVersion: 1,
          availability: {
            activeListingGameId: index === 0 ? 'ACTIVE' : undefined,
            hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, updatedAt: Date.now(),
          },
        });
      }
      return userId;
    });
    await expect(t.withIdentity({ subject: userId }).query(api.vehicleOwnership.capacity, {}))
      .resolves.toEqual({ used: 11, limit: 12, full: false });
  });

  test('backfill counts all 1,001 active vehicles and excludes archived vehicles', async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      for (let index = 0; index < 1_001; index += 1) {
        await ctx.db.insert('vehicles', vehicleDocument(`ACTIVE-${index}`, playerId));
      }
      await ctx.db.insert('vehicles', vehicleDocument('ARCHIVED', playerId, true));
      return { userId };
    });

    await t.mutation(internal.migrations.backfillVehicleOwnershipSummaries.run, {});
    await t.finishAllScheduledFunctions(() => undefined);

    const client = t.withIdentity({ subject: userId });
    await expect(client.query(api.vehicleOwnership.summary, {})).resolves.toEqual({ activeOwnedCount: 1_001 });
    await expect(client.query(api.players.me, {})).resolves.toMatchObject({ ownedVehicleCount: 1_001 });
    await expect(client.query(api.vehicleOwnership.ownsVehicle, { vehicleGameId: 'ACTIVE-1000' })).resolves.toBe(true);
    await expect(client.query(api.vehicleOwnership.ownsVehicle, { vehicleGameId: 'ARCHIVED' })).resolves.toBe(false);

    // Yeniden çalıştırmak çift saymamalı.
    await t.mutation(internal.migrations.backfillVehicleOwnershipSummaries.run, {});
    await t.finishAllScheduledFunctions(() => undefined);
    await expect(client.query(api.vehicleOwnership.summary, {})).resolves.toEqual({ activeOwnedCount: 1_001 });
  });
});

describe('vehicle ownership event source', () => {
  test('owner pages are full and exclude other owners before pagination', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      await ctx.db.insert('vehicles', vehicleDocument('FILTERED', playerId));
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicleOwnershipEvents', {
          eventKey: `filtered-${index}`, vehicleGameId: 'FILTERED', ownerType: 'player',
          ownerId: index % 2 === 0 ? playerId : 'another-owner', ownerName: 'Owner',
          acquiredAt: index, acquiredPrice: index, source: 'sale', createdAt: index,
        });
      }
      return userId;
    });
    const client = t.withIdentity({ subject: userId });
    const first = await client.query(api.vehicleOwnership.historyPaged, {
      vehicleGameId: 'FILTERED', paginationOpts: { cursor: null, numItems: 3 },
    });
    expect(first.page.map(row => row.acquiredAt)).toEqual([10, 8, 6]);
    expect(first.isDone).toBe(false);
    const second = await client.query(api.vehicleOwnership.historyPaged, {
      vehicleGameId: 'FILTERED', paginationOpts: { cursor: first.continueCursor, numItems: 3 },
    });
    expect(second.page.map(row => row.acquiredAt)).toEqual([4, 2, 0]);
  });

  test('public callers cannot read ownership history even with 1,001 events', async () => {
    const t = convexTest(schema, modules);
    const { gameId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      const gameId = 'EVENT-SCALE-1001';
      await ctx.db.insert('vehicles', vehicleDocument(gameId, playerId));
      return { gameId };
    });
    for (let start = 0; start < 1_001; start += 50) {
      await t.run(async (ctx) => {
        for (let index = start; index < Math.min(start + 50, 1_001); index += 1) {
          await ctx.db.insert('vehicleOwnershipEvents', {
            eventKey: `${gameId}:scale:${index}`,
            vehicleGameId: gameId,
            ownerType: 'system',
            ownerId: `system-${index}`,
            ownerName: `Sistem ${index}`,
            acquiredAt: index,
            acquiredPrice: index,
            source: 'migration',
            createdAt: index,
          });
        }
      });
    }
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const page: { page: Array<{ eventKey: string }>; isDone: boolean; continueCursor: string } =
        await t.query(api.vehicleOwnership.historyPaged, {
          vehicleGameId: gameId,
          paginationOpts: { cursor, numItems: 73 },
        });
      for (const event of page.page) seen.add(event.eventKey);
      cursor = page.isDone ? null : page.continueCursor;
      if (page.isDone) break;
    } while (cursor !== null);
    expect(seen.size).toBe(0);
  });

  test('durable backfill resumes across pages and a completed retry stays idempotent', async () => {
    const t = convexTest(schema, modules);
    const { playerId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      for (let index = 0; index < 81; index += 1) {
        await ctx.db.insert('vehicles', {
          ...vehicleDocument(`BACKFILL-${index}`, playerId),
          ownershipHistory: [{
            id: 'shared-legacy-id', ownerType: 'player', ownerId: playerId,
            ownerName: 'Özet Oyuncusu', acquiredAt: index, acquiredPrice: index,
          }],
        });
      }
      await ctx.db.insert('listings', {
        gameId: 'BACKFILL-ACTIVE-LISTING',
        vehicleGameId: 'BACKFILL-0',
        brand: 'Aurin', model: 'Scale', trim: 'Base', year: 2025, mileage: 0,
        price: 1_000_000, location: 'İstanbul', sellerType: 'player', sellerId: playerId,
        sellerName: 'Özet Oyuncusu', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
      return { playerId };
    });
    await t.mutation(lifecycleStartRef, {});
    await t.finishAllScheduledFunctions(() => undefined);
    const first = await t.run(async (ctx) => ({
      events: await ctx.db.query('vehicleOwnershipEvents').take(200),
      job: await ctx.db.query('vehicleLifecycleBackfillJobs').withIndex('by_key', (q) => q.eq('key', 'vehicle-lifecycle-v2')).unique(),
      summary: await ctx.db.query('vehicleOwnershipSummaries').withIndex('by_playerId', (q) => q.eq('playerId', playerId)).unique(),
    }));
    expect(first.events).toHaveLength(81);
    expect(first.job).toMatchObject({ status: 'completed', processedVehicles: 81, insertedEvents: 81 });
    expect(first.summary).toMatchObject({ activeListedCount: 1 });
    expect(new Set(first.events.map((event) => event.eventKey)).size).toBe(81);

    await t.mutation(lifecycleStartRef, {});
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await t.run((ctx) => ctx.db.query('vehicleOwnershipEvents').take(200))).toHaveLength(81);
  });
});
