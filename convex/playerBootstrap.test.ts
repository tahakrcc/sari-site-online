import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';

describe('hızlı oyuncu açılış sorgusu', () => {
  it('standart araçları taramadan özel araç kilitlerini ve takipleri korur', async () => {
    const t = convexTest(schema, modules);
    const seeded = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'startup@example.com' });
      const followedUserId = await ctx.db.insert('users', { email: 'followed@example.com' });
      const base = {
        role: 'player' as const,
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
      };
      const playerId = await ctx.db.insert('players', {
        ...base,
        userId,
        displayName: 'Açılış Oyuncusu',
        username: 'startup-player',
        avatarInitials: 'AO',
        unlockedAvatarStyles: ['driver'],
      });
      const followedId = await ctx.db.insert('players', {
        ...base,
        userId: followedUserId,
        displayName: 'Takip Edilen',
        username: 'followed-player',
        avatarInitials: 'TE',
      });
      await ctx.db.insert('playerFollows', {
        followerId: playerId,
        followedId,
        createdAt: Date.now(),
      });
      for (let index = 0; index < 1_001; index += 1) {
        await ctx.db.insert('vehicles', {
          gameId: `SSO-STANDARD-${index}`, brand: 'Test', model: 'Standart', trim: 'Baz', year: 2025,
          mileage: 0, color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 1_000_000, lastSalePrice: 1_000_000, rarity: 'standard', ownerType: 'player',
          ownerId: playerId, ownerName: 'Açılış Oyuncusu', ownershipHistory: [], createdAt: Date.now(),
        });
      }
      await ctx.db.insert('vehicles', {
        gameId: 'SSO-RARE-1', brand: 'Test', model: 'Nadir', trim: 'Özel', year: 2025,
        mileage: 0, color: 'yellow', colorName: 'Sarı', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 2_000_000, lastSalePrice: 2_000_000, rarity: 'rare', ownerType: 'player',
        ownerId: playerId, ownerName: 'Açılış Oyuncusu', ownershipHistory: [], createdAt: Date.now(),
      });
      return { userId, followedId };
    });

    const me = await t.withIdentity({ subject: seeded.userId }).query(api.players.me, {});

    expect(me?.unlockedAvatarStyles).toContain('collector');
    expect(me?.unlockedAvatarStyles).toContain('vehicle:SSO-RARE-1');
    expect(me?.followingPlayerIds).toEqual([seeded.followedId]);
  });
});
