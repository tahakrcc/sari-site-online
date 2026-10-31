/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

describe('mobile release policy', () => {
  test('public default is safe and a stored policy is readable before login', async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.mobileReleasePolicy.current, {})).resolves.toEqual({
      minIosVersion: '1.0.0', minAndroidVersion: '1.0.0',
    });
    await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, role: 'owner', username: 'admin_tk', displayName: 'Admin', avatarInitials: 'A', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      await ctx.db.insert('mobileReleasePolicy', {
        key: 'current', minIosVersion: '1.0.10', minAndroidVersion: '1.0.9', updatedAt: Date.now(), updatedBy: playerId,
      });
    });
    await expect(t.query(api.mobileReleasePolicy.current, {})).resolves.toEqual({
      minIosVersion: '1.0.10', minAndroidVersion: '1.0.9',
    });
  });

  test('anonymous users cannot change the minimum version', async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.mobileReleasePolicy.setMinimumVersions, {
      minIosVersion: '99.0.0', minAndroidVersion: '99.0.0',
    })).rejects.toThrow();
  });
});
