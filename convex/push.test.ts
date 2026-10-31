/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

async function fixture(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email: 'push@example.com' });
    const token = 'ExpoPushToken[valid_token_123456]';
    const playerId = await ctx.db.insert('players', {
      userId, role: 'player', displayName: 'Push Player', username: 'push_player', avatarInitials: 'PP', city: 'İstanbul', balance: 0,
      xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], pushTokens: [token], createdAt: Date.now(),
    });
    return { userId, playerId, token };
  });
}

describe('push delivery receipts', () => {
  it('clears only the authenticated player legacy registrations', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId, token } = await fixture(t);
    await t.withIdentity({ subject: userId }).mutation(api.players.registerPushToken, { token });
    await t.withIdentity({ subject: userId }).mutation(api.players.clearMyPushTokens, {});
    await t.run(async (ctx) => {
      expect((await ctx.db.get(playerId))?.pushTokens).toEqual([]);
      expect(await ctx.db.query('pushTokenRegistrations').withIndex('by_token', q => q.eq('token', token)).unique()).toBeNull();
    });
  });
  it('atomically transfers one physical token to the newly signed-in account', async () => {
    const t = convexTest(schema, modules);
    const first = await fixture(t);
    const second = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'push-second@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Second Player', username: 'push_second', avatarInitials: 'SP', city: 'Ankara', balance: 0,
        xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      return { userId, playerId };
    });
    await t.withIdentity({ subject: first.userId }).mutation(api.players.registerPushToken, { token: first.token });
    await t.withIdentity({ subject: second.userId }).mutation(api.players.registerPushToken, { token: first.token });
    await t.run(async (ctx) => {
      const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', first.token)).unique();
      expect(registration?.playerId).toBe(second.playerId);
      expect((await ctx.db.get(first.playerId))?.pushTokens ?? []).not.toContain(first.token);
      expect((await ctx.db.get(second.playerId))?.pushTokens).toEqual([first.token]);
    });
  });

  it('persists ticket ownership and removes DeviceNotRegistered tokens from receipts', async () => {
    const t = convexTest(schema, modules);
    const { playerId, token } = await fixture(t);
    expect(await t.mutation(internal.push.persistTickets, { results: [{ playerId, token, ticketId: 'ticket-1', ok: true }] })).toEqual(['ticket-1']);
    expect(await t.mutation(internal.push.applyReceipts, { receipts: [{ ticketId: 'ticket-1', ok: false, errorCode: 'DeviceNotRegistered', errorMessage: 'The device is no longer registered', transient: false }] })).toEqual([]);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(playerId))?.pushTokens).toEqual([]);
      const delivery = await ctx.db.query('pushDeliveries').withIndex('by_ticket', (q) => q.eq('ticketId', 'ticket-1')).unique();
      expect(delivery).toMatchObject({ playerId, token, status: 'receipt_error', receiptAttempts: 1, errorCode: 'DeviceNotRegistered', errorMessage: 'The device is no longer registered' });
    });
  });

  it('bounds transient receipt retries and resets to success when a later receipt succeeds', async () => {
    const t = convexTest(schema, modules);
    const { playerId, token } = await fixture(t);
    await t.mutation(internal.push.persistTickets, { results: [{ playerId, token, ticketId: 'ticket-2', ok: true }] });
    expect(await t.mutation(internal.push.applyReceipts, { receipts: [{ ticketId: 'ticket-2', ok: false, errorCode: 'MessageRateExceeded', transient: true }] })).toEqual(['ticket-2']);
    expect(await t.mutation(internal.push.applyReceipts, { receipts: [{ ticketId: 'ticket-2', ok: true, transient: false }] })).toEqual([]);
    await t.run(async (ctx) => {
      const delivery = await ctx.db.query('pushDeliveries').withIndex('by_ticket', (q) => q.eq('ticketId', 'ticket-2')).unique();
      expect(delivery).toMatchObject({ status: 'receipt_ok', receiptAttempts: 2 });
      expect((await ctx.db.get(playerId))?.pushTokens).toEqual([token]);
    });
  });
});
