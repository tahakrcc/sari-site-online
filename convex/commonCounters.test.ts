/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { insertNotification } from './lib/commonCounters';

const modules = import.meta.glob('./**/*.ts');

function playerDocument(userId: Id<'users'>) {
  return {
    userId,
    role: 'player' as const,
    displayName: 'Sayaç Testi',
    username: 'sayac-testi',
    city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni Üye',
    reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
    successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
    followingPlayerIds: [], achievements: [], profileFrame: 'default',
    unlockedProfileFrames: ['default'], showcaseVehicleIds: [], avatarInitials: 'ST', createdAt: 1,
  };
}

test('materialized notification count stays exact above 1,000 and bulk read is idempotent', async () => {
  const t = convexTest(schema, modules);
  const { userId, playerId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    const playerId = await ctx.db.insert('players', playerDocument(userId));
    return { userId, playerId };
  });
  for (let batch = 0; batch < 11; batch += 1) {
    await t.run(async (ctx) => {
      const start = batch * 100;
      const end = Math.min(1_001, start + 100);
      for (let index = start; index < end; index += 1) {
        await insertNotification(ctx, { playerId, type: 'system', title: `${index}`, message: 'test', read: false, createdAt: index });
      }
    });
  }
  const client = t.withIdentity({ subject: userId });
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 1_001 });
  await client.mutation(api.notifications.markAllRead, {});
  await t.finishAllScheduledFunctions(() => undefined);
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 0 });
  await client.mutation(api.notifications.markAllRead, {});
  await t.finishAllScheduledFunctions(() => undefined);
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 0 });
});

test('legacy sources are backfilled once without resetting live counters', async () => {
  const t = convexTest(schema, modules);
  const { userId, playerId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    const otherUserId = await ctx.db.insert('users', {});
    const playerId = await ctx.db.insert('players', playerDocument(userId));
    const otherId = await ctx.db.insert('players', { ...playerDocument(otherUserId), username: 'diger-sayac', displayName: 'Diğer' });
    await ctx.db.insert('notifications', { playerId, type: 'legacy', title: 'Eski', message: 'Eski', read: false, createdAt: 1 });
    await ctx.db.insert('promotionEntitlements', { playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: 1 });
    await ctx.db.insert('messageThreads', {
      participant1Id: playerId, participant2Id: otherId, participant1Name: 'Sayaç Testi', participant2Name: 'Diğer',
      messages: [], participant1UnreadCount: 2, participant2UnreadCount: 0, createdAt: 1, updatedAt: 1,
    });
    await ctx.db.insert('offers', {
      listingGameId: 'LEGACY-OFFER', vehicleGameId: 'LEGACY-VEHICLE', buyerId: otherId, buyerName: 'Diğer',
      sellerType: 'player', sellerId: playerId, sellerName: 'Sayaç Testi', askingPrice: 100, amount: 90,
      status: 'pending', events: [], createdAt: 1, updatedAt: 1,
    });
    await ctx.db.insert('tradeOffers', {
      listingGameId: 'LEGACY-TRADE', targetVehicleGameId: 'TARGET', offeredVehicleGameId: 'OFFERED',
      proposerId: otherId, proposerName: 'Diğer', recipientId: playerId, recipientName: 'Sayaç Testi',
      targetVehicleTitle: 'Hedef', offeredVehicleTitle: 'Teklif', targetVehicleValue: 100, offeredVehicleValue: 90,
      offeredVehicleScrapHistory: false, cashAmount: 10, feeEstimate: 1, status: 'pending', events: [],
      expiresAt: 999_999, createdAt: 1, updatedAt: 1,
    });
    await ctx.db.insert('supportThreads', {
      playerId, playerName: 'Sayaç Testi', status: 'open', unreadForAdmin: 0, unreadForPlayer: 1,
      messages: [], createdAt: 1, updatedAt: 1,
    });
    await insertNotification(ctx, { playerId, type: 'live', title: 'Yeni', message: 'Yeni', read: false, createdAt: 2 });
    return { userId, playerId };
  });
  await t.mutation(internal.migrations.backfillCommonCounters.start, {});
  await t.finishAllScheduledFunctions(() => undefined);
  const client = t.withIdentity({ subject: userId });
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 2 });
  expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(1);
  expect(await client.query(api.messageCenter.summary, {})).toEqual({
    unreadMessages: 1,
    awaitingOffers: 1,
    awaitingTrades: 1,
    unreadSupportThreads: 1,
    total: 4,
  });
  await t.mutation(internal.migrations.backfillCommonCounters.start, {});
  await t.finishAllScheduledFunctions(() => undefined);
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 2 });
  await client.mutation(api.notifications.removeAll, {});
  await t.finishAllScheduledFunctions(() => undefined);
  await client.mutation(api.notifications.removeAll, {});
  await t.finishAllScheduledFunctions(() => undefined);
  expect(await client.query(api.notifications.unreadSummary, {})).toEqual({ unreadCount: 0 });
});
