/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

test('foreground feed belongs to the signed-in player and opening one leaves other unread notices', async () => {
  const t = convexTest(schema, modules);
  const { userId, firstId, secondId } = await t.run(async (ctx) => {
    const makePlayer = async (username: string) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: username, username, avatarInitials: 'OY', city: 'İstanbul',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default',
        unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: 1,
      });
      return { userId, playerId };
    };
    const owner = await makePlayer('banner_owner');
    const stranger = await makePlayer('banner_stranger');
    const firstId = await ctx.db.insert('notifications', {
      playerId: owner.playerId, type: 'message', title: 'Mesaj', message: 'İlk', read: false, createdAt: 1,
    });
    const secondId = await ctx.db.insert('notifications', {
      playerId: owner.playerId, type: 'offer', title: 'Teklif', message: 'İkinci', read: false, createdAt: 2,
    });
    await ctx.db.insert('notifications', {
      playerId: stranger.playerId, type: 'offer', title: 'Özel', message: 'Başkasına ait', read: false, createdAt: 3,
    });
    return { userId: owner.userId, firstId, secondId };
  });
  const owner = t.withIdentity({ subject: userId });
  expect((await owner.query(api.notifications.latestForBanner, {})).map((item) => item._id)).toEqual([secondId, firstId]);
  await owner.mutation(api.notifications.markRead, { notificationId: secondId });
  const notices = await owner.query(api.notifications.latestForBanner, {});
  expect(notices.find((item) => item._id === secondId)?.read).toBe(true);
  expect(notices.find((item) => item._id === firstId)?.read).toBe(false);
});
