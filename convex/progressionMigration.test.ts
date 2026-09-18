import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { internal } from './_generated/api';
import { modules } from './test.setup';

describe('oyuncu seviye geçişi', () => {
  it('mevcut XP için yeni eğriye göre seviyeyi hemen yükseltir', async () => {
    const t = convexTest(schema, modules);
    const playerId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'progression-migration@example.com' });
      return ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Eski Seviye', username: 'eski-seviye', avatarInitials: 'ES', city: 'İstanbul',
        balance: 1_000_000, xp: 71_800, level: 40, levelTitle: 'Uzman Tüccar', reputationRating: 5, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
        followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        unlockedAvatarStyles: ['driver'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
    });

    const result = await t.mutation(internal.migrations.recomputePlayerProgression.run, {});
    const player = await t.run((ctx) => ctx.db.get(playerId));
    expect(result.updated).toBe(1);
    expect(player?.level).toBe(50);
    expect(player?.levelTitle).toBe('Piyasa Ustası');
  });
});
