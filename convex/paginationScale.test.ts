import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, index: number, role: 'player' | 'owner' = 'player') {
  return {
    userId,
    role,
    displayName: `Oyuncu ${index}`,
    username: `pagination_player_${index}`,
    city: 'İstanbul',
    balance: index,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Üye',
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
    profileFrame: 'default',
    unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [],
    avatarInitials: 'OY',
    createdAt: index,
  };
}

async function collectPages<T>(load: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const result = await load(cursor);
    items.push(...result.page);
    cursor = result.isDone ? null : result.continueCursor;
  } while (cursor !== null);
  return items;
}

describe('cursor pagination scale guards', () => {
  test('1.001 araç kimliği ve favori kaydı cursor ile eksiksiz okunur', async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId, 30_000));
      for (let index = 0; index < 1_001; index += 1) {
        const gameId = `scale-vehicle-${index}`;
        await ctx.db.insert('vehicles', {
          gameId, brand: 'Scale', model: 'Cursor', trim: 'Base', year: 2025, mileage: index,
          color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 1_000_000, lastSalePrice: 1_000_000, rarity: 'standard', ownerType: 'player',
          ownerId: playerId, ownerName: 'Scale Player', ownershipHistory: [], createdAt: index,
        });
        await ctx.db.insert('favorites', {
          playerId, listingGameId: `missing-listing-${index}`, vehicleGameId: gameId,
          title: `Favori ${index}`, priceAtSave: 1_000_000, savedAt: index,
        });
      }
      return { userId };
    });
    const player = t.withIdentity({ subject: userId });
    const vehicleIds = await collectPages((cursor) => player.query(api.vehicles.myVehicleIdsPaged, {
      paginationOpts: { cursor, numItems: 97 },
    }));
    const favorites = await collectPages((cursor) => player.query(api.watchlist.myFavoritesPaged, {
      paginationOpts: { cursor, numItems: 97 },
    }));
    expect(vehicleIds).toHaveLength(1_001);
    expect(new Set(vehicleIds).size).toBe(1_001);
    // Eski mağaza sürümü için endpoint varlığını koruruz; yeni istemci bunun
    // sınırlı sonucuna güvenmez ve yukarıdaki sayfalı sorguyu kullanır.
    expect(await player.query(api.vehicles.myVehicleIds, {})).toHaveLength(1_000);
    expect(favorites).toHaveLength(1_001);
    expect(await player.query(api.watchlist.myFavoriteListingIds, {})).toHaveLength(1_000);
  });

  test('1.001 engel kaydı rehber sorgusunu tüm engel geçmişini okumaya zorlamaz', async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const sharedUserId = await ctx.db.insert('users', {});
      const viewerId = await ctx.db.insert('players', { ...playerDocument(userId, 40_000), role: 'admin' });
      for (let index = 0; index < 1_001; index += 1) {
        const blockedId = await ctx.db.insert('players', playerDocument(sharedUserId, 41_000 + index));
        await ctx.db.insert('playerBlocks', { blockerId: viewerId, blockedId, createdAt: index });
      }
      return { userId };
    });
    const page = await t.withIdentity({ subject: userId }).query(api.players.directoryPaged, {
      paginationOpts: { cursor: null, numItems: 40 },
    });
    expect(page.page).toEqual([]);
    expect(page.isDone).toBe(false);
  });

  test('501. auth verifier kaydının ötesine cursor ile devam eder', async () => {
    const t = convexTest(schema, modules);
    const { jobId, sessionId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 60_000 });
      for (let index = 0; index < 501; index += 1) {
        await ctx.db.insert('authVerifiers', { sessionId, signature: `verifier-${index}` });
      }
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId, status: 'running', phase: 'auth', createdAt: 1, updatedAt: 1, tombstoneId: 'deleted:scale-auth',
      });
      return { jobId, sessionId };
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      expect(await ctx.db.get(sessionId)).toBeNull();
      expect(await ctx.db.query('authVerifiers').first()).toBeNull();
      expect((await ctx.db.get(jobId))?.status).toBe('completed');
    });
  });

  test('501 yorum silinirken itibar özeti ilk 500 kayıtta kalmaz', async () => {
    const t = convexTest(schema, modules);
    const { jobId, targetId } = await t.run(async (ctx) => {
      const deletedUserId = await ctx.db.insert('users', {});
      const targetUserId = await ctx.db.insert('users', {});
      const deletedPlayerId = await ctx.db.insert('players', playerDocument(deletedUserId, 50_000));
      const targetId = await ctx.db.insert('players', {
        ...playerDocument(targetUserId, 50_001), reputationRating: 5, reputationReviewCount: 501,
      });
      for (let index = 0; index < 501; index += 1) {
        const transactionId = await ctx.db.insert('transactions', {
          listingGameId: `review-listing-${index}`, vehicleGameId: `review-vehicle-${index}`,
          buyerType: 'player', buyerId: targetId, buyerName: 'Target', sellerType: 'player',
          sellerId: deletedPlayerId, sellerName: 'Deleted', price: 1_000_000,
          source: 'listing', completedAt: index,
        });
        await ctx.db.insert('reviews', {
          transactionId, vehicleGameId: `review-vehicle-${index}`, reviewerId: deletedPlayerId,
          reviewerName: 'Deleted', revieweeId: targetId, revieweeName: 'Target',
          rating: 5, tagIds: [], createdAt: index,
        });
      }
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId: deletedUserId, playerId: deletedPlayerId, status: 'running', phase: 'reviewsReviewer',
        createdAt: 1, updatedAt: 1, tombstoneId: 'deleted:scale-reviews',
      });
      return { jobId, targetId };
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      const target = await ctx.db.get(targetId);
      expect(target?.reputationReviewCount).toBe(0);
      expect(target?.reputationRating).toBe(0);
      expect(await ctx.db.query('reviews').withIndex('by_reviewee', (q) => q.eq('revieweeId', targetId)).first()).toBeNull();
    });
  });

  test('521 notifications are all reachable and bulk actions have no client-side ceiling', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId, 0));
      for (let index = 0; index < 521; index += 1) {
        await ctx.db.insert('notifications', {
          playerId,
          type: 'system',
          title: `Bildirim ${index}`,
          message: 'Ölçek testi',
          read: false,
          createdAt: index,
        });
      }
      return { userId, playerId };
    });
    const player = t.withIdentity({ subject: userId });

    const notifications = await collectPages((cursor) => player.query(api.notifications.minePaged, {
      paginationOpts: { cursor, numItems: 73 },
    }));
    expect(notifications).toHaveLength(521);
    expect(new Set(notifications.map((item) => item.id)).size).toBe(521);
    const legacyNotifications = await player.query(api.notifications.mine, {});
    expect(legacyNotifications).toHaveLength(100);
    expect(legacyNotifications[0]?.title).toBe('Bildirim 520');
    expect(legacyNotifications[99]?.title).toBe('Bildirim 421');
    const unreadState = await collectPages((cursor) => player.query(api.notifications.unreadStatePaged, {
      paginationOpts: { cursor, numItems: 83 },
    }));
    expect(unreadState.filter((item) => !item.read)).toHaveLength(521);

    await player.mutation(api.notifications.markAllRead, {});
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await t.run(async (ctx) => {
      const rows = await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', playerId)).take(600);
      return rows.filter((row) => !row.read).length;
    })).toBe(0);

    await player.mutation(api.notifications.removeAll, {});
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await t.run((ctx) => ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', playerId)).first())).toBeNull();
  });

  test('admin can page 1.001 players without skips or duplicates', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const adminUserId = await ctx.db.insert('users', {});
      const sharedUserId = await ctx.db.insert('users', {});
      const adminId = await ctx.db.insert('players', playerDocument(adminUserId, 10_000, 'owner'));
      const authSessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', {
        playerId: adminId,
        authSessionId,
        verifiedAt: Date.now(),
        verifiedUntil: Date.now() + 60_000,
      });
      for (let index = 0; index < 1_001; index += 1) {
        await ctx.db.insert('players', playerDocument(sharedUserId, index));
      }
      return { adminUserId, authSessionId };
    });
    const admin = t.withIdentity({ subject: `${ids.adminUserId}|${ids.authSessionId}` });
    const players = await collectPages((cursor) => admin.query(api.adminPanel.playersPaged, {
      paginationOpts: { cursor, numItems: 61 },
    }));
    expect(players).toHaveLength(1_002);
    expect(new Set(players.map((player) => player.id)).size).toBe(1_002);
    expect(players.some((player) => player.username === 'pagination_player_1000')).toBe(true);
  }, 30_000);

  test('buy requests and support threads continue beyond 500 rows', async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        ...playerDocument(userId, 20_000),
        gallery: {
          id: 'pagination-gallery', name: 'Pagination Galeri', slug: 'pagination-galeri',
          description: 'Test', foundedAt: 1, theme: 'classic',
        },
      });
      for (let index = 0; index < 521; index += 1) {
        await ctx.db.insert('buyRequests', {
          galleryOwnerId: playerId,
          galleryName: 'Pagination Galeri',
          maxPrice: 1_000_000 + index,
          status: 'active',
          expiresAt: 99_999_999,
          createdAt: index,
        });
        await ctx.db.insert('supportThreads', {
          playerId,
          playerName: 'Oyuncu 20000',
          status: 'open',
          messages: [],
          unreadForAdmin: 0,
          unreadForPlayer: 0,
          createdAt: index,
          updatedAt: index,
        });
      }
      return { userId };
    });

    const requests = await collectPages((cursor) => t.query(api.buyRequests.browsePaged, {
      paginationOpts: { cursor, numItems: 71 },
    }));
    expect(requests).toHaveLength(521);
    expect(await t.query(api.buyRequests.browse, {})).toHaveLength(100);

    const player = t.withIdentity({ subject: userId });
    const threads = await collectPages((cursor) => player.query(api.support.myThreadsPaged, {
      paginationOpts: { cursor, numItems: 71 },
    }));
    expect(threads).toHaveLength(521);
  });
});
