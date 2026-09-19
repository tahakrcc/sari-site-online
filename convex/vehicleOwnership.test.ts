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
  test('1,001 ownership events are cursor-paged without a vehicle document array', async () => {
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
    expect(seen.size).toBe(1_001);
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
