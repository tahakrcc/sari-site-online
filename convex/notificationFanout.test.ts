import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

describe('notification fan-out recovery', () => {
  it('restarts stale work and quarantines a poison job after bounded retries', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'fanout-recovery@example.com' });
      const galleryOwnerId = await ctx.db.insert('players', {
        userId,
        role: 'player',
        displayName: 'Kurtarma Galerisi',
        username: 'kurtarma_galerisi',
        avatarInitials: 'KG',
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
        createdAt: Date.now(),
      });
      const staleAt = Date.now() - 10 * 60 * 1000;
      const recoverableId = await ctx.db.insert('notificationFanoutJobs', {
        kind: 'gallery_followers',
        phase: 'followers',
        status: 'running',
        galleryOwnerId,
        notificationTitle: 'Yeni araç',
        message: 'Yeni araç galeride.',
        eventAt: staleAt,
        processed: 0,
        notified: 0,
        retryCount: 0,
        createdAt: staleAt,
        updatedAt: staleAt,
      });
      const poisonId = await ctx.db.insert('notificationFanoutJobs', {
        kind: 'listing_closed',
        phase: 'favorites',
        status: 'queued',
        eventAt: staleAt,
        processed: 0,
        notified: 0,
        retryCount: 5,
        createdAt: staleAt,
        updatedAt: staleAt,
      });
      return { recoverableId, poisonId };
    });

    const result = await t.mutation(internal.lib.notificationFanout.recoverStale, {});
    expect(result).toEqual({ recovered: 1, failed: 1 });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const recoverable = await ctx.db.get(ids.recoverableId);
      const poison = await ctx.db.get(ids.poisonId);
      expect(recoverable).toMatchObject({
        status: 'completed',
        retryCount: 0,
        processed: 0,
        notified: 0,
      });
      expect(recoverable?.completedAt).toBeTypeOf('number');
      expect(poison).toMatchObject({
        status: 'failed',
        retryCount: 5,
        lastError: 'Otomatik kurtarma denemeleri tükendi.',
      });
      expect(poison?.failedAt).toBeTypeOf('number');
    });
  });
});
