/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';

import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';

const startRef = makeFunctionReference<'mutation', { reset?: boolean }, null>(
  'migrations/safeTransition:startInternal',
);
const runRef = makeFunctionReference<'mutation', {}, null>('migrations/safeTransition:run');
const publicStartRef = makeFunctionReference<'mutation', { reset?: boolean }, null>('migrations/safeTransition:start');
const publicStatusRef = makeFunctionReference<'query', {}, unknown>('migrations/safeTransition:status');
const operationalRef = makeFunctionReference<
  'mutation',
  { reset?: boolean },
  { phase: string; processed: number; done: boolean }
>('migrations/backfillOperationalMetrics:run');

function playerFields(userId: Id<'users'>, index: number) {
  return {
    userId,
    role: 'player' as const,
    displayName: `Migration ${index}`,
    username: `migration_${index}`,
    avatarInitials: 'MG',
    city: 'İstanbul',
    balance: 1_000 + index,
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
    createdAt: 1_700_000_000_000 + index,
  };
}

function listingFields(gameId: string, sellerId: Id<'players'>) {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: 'Aurin',
    model: 'A4',
    trim: 'Premium',
    year: 2025,
    mileage: 10_000,
    price: 1_500_000,
    location: 'İstanbul',
    sellerType: 'player' as const,
    sellerId,
    sellerName: 'Satıcı',
    sellerRating: 5,
    status: 'active' as const,
    fuel: 'Benzin',
    transmission: 'Otomatik',
    color: 'Sarı',
    postedAtLabel: 'Şimdi',
    publishedAt: 1_700_000_000_000,
  };
}

describe('güvenli ölçek migration kapısı', () => {
  it('geçiş başlatma ve durum uçlarını yönetici doğrulaması olmadan açmaz', async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(publicStartRef, {})).rejects.toThrow();
    await expect(t.query(publicStatusRef, {})).resolves.toBeNull();
  });

  it('521 oyuncuyu kesintiden sonra kaldığı yerden doğrular ve ikinci çalıştırmada çoğaltmaz', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      for (let index = 0; index < 521; index += 1) {
        await ctx.db.insert('players', playerFields(userId, index));
      }
    });

    await t.mutation(startRef, {});
    await t.mutation(runRef, {}); // scheduler zinciri yarıda kesilmiş gibi aynı fazı tekrar dürt.
    await t.mutation(startRef, {});
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const state = await ctx.db.query('safeMigrationState').withIndex('by_key', (q) => q.eq('key', 'scale_v1')).unique();
      const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
      expect(state).toMatchObject({ status: 'completed', phase: 'done', rawTotalPlayers: 521, mismatchReport: [] });
      expect(metrics?.totalPlayers).toBe(521);
    });

    await t.mutation(startRef, {});
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      expect(await ctx.db.query('safeMigrationState').collect()).toHaveLength(1);
      expect(await ctx.db.query('weeklyMissionMetricsBackfill').collect()).toHaveLength(1);
      expect(await ctx.db.query('contestScoreBackfillState').collect()).toHaveLength(1);
    });
  }, 60_000);

  it('501 üzeri favoriyi cursor alt işiyle sayar ve tekrar güvenli çalışır', async () => {
    const t = convexTest(schema, modules);
    const { listingGameId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerFields(userId, 1));
      const listingGameId = 'migration-favorite-scale';
      await ctx.db.insert('listings', listingFields(listingGameId, playerId));
      for (let index = 0; index < 521; index += 1) {
        await ctx.db.insert('favorites', {
          playerId,
          listingGameId,
          vehicleGameId: `favorite-vehicle-${index}`,
          title: `Favori ${index}`,
          priceAtSave: 1_500_000,
          savedAt: index,
        });
      }
      return { listingGameId };
    });

    await t.mutation(operationalRef, { reset: true });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.mutation(operationalRef, {});
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId)).unique();
      const jobs = await ctx.db.query('listingFavoriteBackfillJobs')
        .withIndex('by_listingGameId', (q) => q.eq('listingGameId', listingGameId)).collect();
      expect(stats?.favoriteCount).toBe(521);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({ status: 'completed', favoriteCount: 521 });
    });
  }, 60_000);

  it('eski ve yeni toplam uyuşmazlığını hazır saymadan açıkça raporlar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerFields(userId, 1));
    });
    await t.mutation(startRef, {});
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
      if (!metrics) throw new Error('Test metriği oluşmadı.');
      await ctx.db.patch(metrics._id, { totalPlayers: 999 });
    });
    await t.mutation(startRef, { reset: true });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const state = await ctx.db.query('safeMigrationState').withIndex('by_key', (q) => q.eq('key', 'scale_v1')).unique();
      expect(state?.status).toBe('failed');
      expect(state?.mismatchReport?.some((message) => message.startsWith('Oyuncu:'))).toBe(true);
    });
  }, 60_000);
});
