import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';
import { internal } from './_generated/api';
import { galleryProgression, materializeGalleryProgression, newGalleryProgression } from '../shared/galleryProgression';
import { patchPlayerWithMetrics } from './lib/metrics';

const gallery = { id: 'g', name: 'Garaj', slug: 'garaj', description: '', theme: 'classic', foundedAt: 1 };
async function owner(t: ReturnType<typeof convexTest>, level = 25, sales = 0, legacy = false) {
  return t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    return ctx.db.insert('players', {
      userId, role: 'player', displayName: 'Owner', username: 'owner', avatarInitials: 'OW', city: 'Adana',
      balance: 1_000_000, xp: 0, level, levelTitle: 'Owner', reputationRating: 5, reputationReviewCount: 1,
      purchaseCount: 0, saleCount: sales, successfulSaleCount: sales, totalTradeVolume: 0, totalProfit: 0,
      followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default',
      unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: 1,
      gallery: { ...gallery, ...(legacy ? {} : newGalleryProgression(sales)) },
    });
  });
}
describe('commercial gallery progression', () => {
  it('starts high-level new galleries at base, excludes earlier sales, and requires reputation as well as sales', () => {
    const base = { level: 100, successfulSaleCount: 50, reputationRating: 5, gallery: newGalleryProgression(50) };
    expect(galleryProgression(base)).toMatchObject({ tier: 1, earnedSales: 0, inventorySlots: 12, weeklyUpkeep: 10_000 });
    expect(galleryProgression({ ...base, successfulSaleCount: 55, reputationRating: 2.9 }).tier).toBe(1);
    expect(galleryProgression({ ...base, successfulSaleCount: 55, reputationRating: 3 }).tier).toBe(2);
    expect(galleryProgression({ ...base, successfulSaleCount: 70, reputationRating: 3.9 }).tier).toBe(2);
    expect(galleryProgression({ ...base, successfulSaleCount: 70, reputationRating: 4 })).toMatchObject({ tier: 3, weeklyUpkeep: 10_000 });
  });
  it('captures legacy rights before XP increases and preserves earned tiers after rating falls', async () => {
    const t = convexTest(schema, modules);
    const id = await owner(t, 14, 10, true);
    await t.run(async ctx => {
      const current = (await ctx.db.get(id))!;
      await patchPlayerWithMetrics(ctx, current, { level: 100 });
      const captured = (await ctx.db.get(id))!;
      expect(galleryProgression(captured)).toMatchObject({ tier: 1, earnedSales: 0, inventorySlots: 12 });
      await patchPlayerWithMetrics(ctx, captured, { successfulSaleCount: 15 });
      const grown = (await ctx.db.get(id))!;
      expect(galleryProgression(grown).tier).toBe(2);
      await patchPlayerWithMetrics(ctx, grown, { reputationRating: 1 });
      expect(galleryProgression((await ctx.db.get(id))!).tier).toBe(2);
    });
  });
  it('migration preserves legacy capacity and upkeep and is idempotent', async () => {
    const t = convexTest(schema, modules);
    const large = await owner(t, 75, 100, true);
    const medium = await owner(t, 20, 50, true);
    expect(await t.mutation(internal.migrations.backfillGalleryProgression.run, {})).toMatchObject({ updated: 2, isDone: true });
    const records = await t.run(async ctx => [await ctx.db.get(large), await ctx.db.get(medium)]);
    expect(galleryProgression(records[0]!)).toMatchObject({ tier: 3, inventorySlots: 45, weeklyUpkeep: 50_000, earnedSales: 0 });
    expect(galleryProgression(records[1]!)).toMatchObject({ tier: 2, inventorySlots: 24, weeklyUpkeep: 25_000 });
    expect(materializeGalleryProgression(records[0]!)).toMatchObject({ successfulSalesBaseline: 100 });
    expect(await t.mutation(internal.migrations.backfillGalleryProgression.run, {})).toMatchObject({ updated: 0 });
  });
  it('migration limits each invocation and preserves cursor continuation', async () => {
    const t = convexTest(schema, modules);
    for (let i = 0; i < 101; i++) await owner(t, 25, i, true);
    const first = await t.mutation(internal.migrations.backfillGalleryProgression.run, {});
    expect(first).toEqual({ scanned: 100, updated: 100, isDone: false });
    await t.finishAllScheduledFunctions(() => new Promise(resolve => setTimeout(resolve, 0)));
    const all = await t.run(ctx => ctx.db.query('players').collect());
    expect(all.filter(p => p.gallery?.progressionVersion === 1)).toHaveLength(101);
    expect((await t.mutation(internal.migrations.backfillGalleryProgression.run, {})).updated).toBe(0);
    await t.finishAllScheduledFunctions(() => new Promise(resolve => setTimeout(resolve, 0)));
  });

});
