import { afterEach, expect, test, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import { modules } from './test.setup';
import { carQuizDay } from '../shared/carQuiz';

const sendDue = makeFunctionReference<'mutation', {cursor?:string;dayKey?:string}, null>('activityReminderNotifications:sendDue');
afterEach(() => vi.useRealTimers());

test('activity reminders require opt-in, send once per day, and skip a completed daily quiz', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-25T15:00:00Z'));
  const t = convexTest(schema, modules);
  const dayKey = carQuizDay(Date.now()).dayKey;
  const players = await t.run(async ctx => {
    const create = async (username: string) => {
      const userId = await ctx.db.insert('users', {});
      return ctx.db.insert('players', { userId, role: 'player', displayName: username, username,
        avatarInitials: 'OY', city: 'İstanbul', balance: 0, xp: 0, level: 1,
        levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0,
        totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now() });
    };
    const opted = await create('opted'), silent = await create('silent'), finished = await create('finished'), pushOnly = await create('pushOnly');
    await ctx.db.insert('notificationPreferences', { playerId: opted,
      values: { activity_reminder: { push: false, inApp: true } } });
    await ctx.db.insert('notificationPreferences', { playerId: finished,
      values: { activity_reminder: { push: false, inApp: true } } });
    await ctx.db.insert('notificationPreferences', { playerId: pushOnly,
      values: { activity_reminder: { push: true, inApp: false } } });
    await ctx.db.insert('carQuizPacks', { dayKey, questions: [], createdAt: Date.now() });
    await ctx.db.insert('carQuizDays', { playerId: finished, dayKey,
      runsStarted: 1, unlockedRuns: 1, createdAt: Date.now() });
    return { opted, silent, finished, pushOnly };
  });
  await t.mutation(sendDue, {});
  await t.mutation(sendDue, {});
  const deliveries = await t.run(ctx => ctx.db.query('activityReminderDeliveries').take(10));
  const notifications = await t.run(ctx => ctx.db.query('notifications').take(10));
  expect(deliveries).toHaveLength(2);
  expect(deliveries).toContainEqual(expect.objectContaining({ playerId: players.opted, activity: 'quiz' }));
  expect(deliveries).toContainEqual(expect.objectContaining({ playerId: players.pushOnly, activity: 'quiz' }));
  expect(notifications).toMatchObject([{ playerId: players.opted, type: 'activity_reminder' }]);
});
