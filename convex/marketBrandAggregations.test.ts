/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { ensureBrandWeek } from './lib/weeklyBrandCore';
import { incrementMarketCount } from './lib/aggregations';

describe('Marka bazlı pazar sayaçları', () => {
  it('bir marka birden fazla sayfaya yayılsa da kesin toplamı kurar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let index = 0; index < 30; index += 1) {
        await ctx.db.insert('marketAggregations', {
          brand: 'Tovas', model: `Model ${index}`, count: 1,
          category: 'automobile', categoryCounts: { automobile: 1 }, categoryCountsReady: true,
        });
      }
      for (const brand of ['Fiot', 'Reno', 'Suzuko']) {
        await ctx.db.insert('marketAggregations', {
          brand, model: 'Tek Model', count: 4,
          category: 'automobile', categoryCounts: { automobile: 4 }, categoryCountsReady: true,
        });
      }
      await ctx.db.insert('marketBrandAggregationBackfills', {
        key: 'v1', status: 'running', phase: 'source', processed: 0, updatedAt: Date.now(),
      });
    });

    await t.mutation(internal.marketBrandAggregations.processBackfill, {});
    await t.finishAllScheduledFunctions(() => {});

    await t.run(async ctx => {
      const tovas = await ctx.db.query('marketBrandAggregations')
        .withIndex('by_brand', q => q.eq('brand', 'Tovas')).unique();
      expect(tovas?.count).toBe(30);
      const state = await ctx.db.query('marketBrandAggregationBackfills')
        .withIndex('by_key', q => q.eq('key', 'v1')).unique();
      expect(state?.status).toBe('completed');
      const week = await ensureBrandWeek(ctx, Date.now());
      expect(week?.brands).toHaveLength(4);
      expect(new Set(week?.brands).size).toBe(4);
    });
  });

  it('taşıma sürerken canlı değişiklikleri bir kez sayar ve tekrar çalıştırılabilir', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let index = 0; index < 30; index += 1) {
        await ctx.db.insert('marketAggregations', {
          brand: 'Reno', model: `Model ${index.toString().padStart(2, '0')}`, count: 1,
          category: 'automobile', categoryCounts: { automobile: 1 }, categoryCountsReady: true,
        });
      }
      await ctx.db.insert('marketBrandAggregationBackfills', {
        key: 'v1', status: 'running', phase: 'source', processed: 0, updatedAt: Date.now(),
      });
    });

    await t.mutation(internal.marketBrandAggregations.processBackfill, {});
    await t.run(async ctx => {
      await incrementMarketCount(ctx, 'Reno', 'Model 00', 1, 'automobile', 'player');
      await incrementMarketCount(ctx, 'Reno', 'Model 29', 1, 'automobile', 'player');
    });
    await t.finishAllScheduledFunctions(() => {});

    await t.run(async ctx => {
      const total = await ctx.db.query('marketBrandAggregations')
        .withIndex('by_brand', q => q.eq('brand', 'Reno')).unique();
      expect(total?.count).toBe(32);
    });

    await t.mutation(internal.marketBrandAggregations.startBackfill, {});
    await t.finishAllScheduledFunctions(() => {});
    await t.run(async ctx => {
      const total = await ctx.db.query('marketBrandAggregations')
        .withIndex('by_brand', q => q.eq('brand', 'Reno')).unique();
      expect(total?.count).toBe(32);
    });
  });
});
