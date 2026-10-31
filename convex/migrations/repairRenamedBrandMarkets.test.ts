/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { convexTest } from 'convex-test';
import schema from '../schema';
import { modules } from '../test.setup';
import { internal } from '../_generated/api';

const market = (brand: string, price: number) => ({
  brand, price, previousClose: price, dayKey: '2026-10-29', totalVolume: 100,
  lastCandledVolume: 80, history: Array(24).fill(price), lastTickAt: 0,
  updatedAt: 0, formulaVersion: 6,
});

describe('renamed brand market repair', () => {
  it('archives the collided quote and preserves the high-quote holder value', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async ctx => {
      const keep = await ctx.db.insert('brandMarkets', market('Alfa Romen', 1000));
      const remove = await ctx.db.insert('brandMarkets', market('Alfa Romen', 2200));
      const playerId = await ctx.db.insert('players', {
        userId: await ctx.db.insert('users', {}), username: 'holder', displayName: 'Holder',
        role: 'player', avatarInitials: 'H', avatarStyle: 'driver', city: 'İstanbul',
        balance: 0, xp: 0, level: 3, levelTitle: 'Yeni', reputationRating: 5,
        reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [], createdAt: 0,
      });
      const position = await ctx.db.insert('brandPositions', {
        playerId, brand: 'Alfa Romen', quantity: 10, costBasis: 22000, updatedAt: 0,
      });
      return { keep, remove, position };
    });
    const before = await t.query(internal.migrations.repairRenamedBrandMarkets.inspect, {});
    expect(before.find(row => row.brand === 'Alfa Romen')?.markets).toHaveLength(2);
    expect(await t.mutation(internal.migrations.repairRenamedBrandMarkets.repairOne,
      { brand: 'Alfa Romen' })).toEqual({ repaired: true, convertedPositions: 1 });
    expect(await t.mutation(internal.migrations.repairRenamedBrandMarkets.repairOne,
      { brand: 'Alfa Romen' })).toEqual({ repaired: false, convertedPositions: 0 });
    await t.run(async ctx => {
      expect(await ctx.db.get(ids.remove)).toBeNull();
      expect((await ctx.db.get(ids.keep))?.totalVolume).toBe(200);
      expect((await ctx.db.get(ids.position))?.quantity).toBe(22);
      expect((await ctx.db.get(ids.position))?.costBasis).toBe(22000);
      expect(await ctx.db.query('brandMarketRepairArchives').collect()).toHaveLength(1);
    });
  });
});
