/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { activeFilteredCount } from './listings';
import type { QueryCtx } from './_generated/server';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';

const modules = import.meta.glob('./**/*.*s');

it('pazar sayfaları marka sayacı hazır alanını içeren kayıtları döndürür', async () => {
  const t = convexTest(schema, modules);
  await t.run(async ctx => {
    await ctx.db.insert('marketAggregations', {
      brand: 'Adrio', model: 'Alteo 472', category: 'caravan', count: 2,
      brandAggregateReady: true,
    });
  });
  const result = await t.query(api.listings.marketAggregationsPaged, {
    paginationOpts: { cursor: null, numItems: 10 },
  });
  expect(result.page[0]).toMatchObject({ brand: 'Adrio', brandAggregateReady: true });
});

describe('ilan konum filtresi', () => {
  it('konum sayacı ilan taramadan bilinmeyen sonuç döndürür', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'konum@example.com' });
      const sellerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Konum Testi', username: 'konum_testi', avatarInitials: 'KT', city: 'Adana', balance: 0,
        xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      const base = {
        brand: 'Test', model: 'Car', trim: 'Base', year: 2025, mileage: 1, price: 1_000_000,
        sellerType: 'player' as const, sellerId, sellerName: 'Konum Testi', sellerRating: 5, status: 'active' as const,
        fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      };
      await ctx.db.insert('listings', { ...base, gameId: 'adana-ceyhan', vehicleGameId: 'vehicle-1', location: 'Adana, Ceyhan' });
      await ctx.db.insert('listings', { ...base, gameId: 'ankara-cankaya', vehicleGameId: 'vehicle-2', location: 'Ankara, Çankaya', model: 'Ceyhan' });
    });

    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Adana' })).toBeNull();
    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Ceyhan' })).toBeNull();
    expect(await t.query(api.listings.activeFilteredCount, { locationQuery: 'Ankara' })).toBeNull();
  });
});


describe('bounded filtered counts', () => {
  it('never presents a truncated multi-brand price count as zero', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let index = 0; index < 5003; index++) await ctx.db.insert('listings', {
        gameId: `count-${index}`, vehicleGameId: `count-vehicle-${index}`,
        brand: index < 5001 ? 'Other' : 'Target', model: 'Car', trim: 'Base', year: 2025, mileage: 1,
        price: 1000 + index, location: 'İstanbul', sellerType: 'system', sellerId: 'system', sellerName: 'System', sellerRating: 5,
        status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi', publishedAt: index,
      });
    });
    const filters = { brands: ['Target', 'Second'], minPrice: 1000 };
    expect(await t.query(api.listings.activeFilteredCount, filters)).toBeNull();
    expect((await t.query(api.listings.listActivePaged, { ...filters, paginationOpts: { cursor: null, numItems: 20 } })).page).toHaveLength(2);
    expect(await t.query(api.listings.activeFilteredCount, { ...filters, minPrice: 6001 })).toBeNull();
    expect(await t.query(api.listings.activeFilteredCount, { ...filters, minPrice: 7000 })).toBeNull();
    expect(await t.query(api.listings.activeFilteredCount, { minPrice: 1000 })).toBeNull();
  });
});


it('marks an incomplete aggregation scan unknown rather than claiming zero', async () => {
  const t = convexTest(schema, modules);
  await t.run(async ctx => {
    for (let index = 0; index < 5002; index++) await ctx.db.insert('marketAggregations', {
      brand: index < 5001 ? 'A' : 'Z', model: `model-${index}`, count: 1,
    });
  });
  expect(await t.query(api.listings.activeFilteredCount, { brands: ['Z'] })).toBe(1);
  expect(await t.query(api.listings.activeFilteredCount, {})).toBeNull();
});

it('price and location counters never query listing documents', async () => {
 const t = convexTest(schema, modules);
 await t.run(async ctx => {
   const query = vi.fn(() => { throw new Error('Counter must not read database'); });
   const handler = (activeFilteredCount as unknown as { _handler: (ctx: QueryCtx, args: FunctionArgs<typeof api.listings.activeFilteredCount>) => Promise<FunctionReturnType<typeof api.listings.activeFilteredCount>> })._handler;
   for (const args of [{ minPrice: 0 }, { maxPrice: 100 }, { locationQuery: 'İstanbul' }, { minPrice: 0, brands: ['A', 'B'] }]) {
     expect(await handler({ ...ctx, db: { ...ctx.db, query } }, args)).toBeNull();
   }
   expect(query).not.toHaveBeenCalled();
 });
});
it('known brand/model counts use summary prefixes beyond unrelated summaries', async () => {
 const t = convexTest(schema, modules);
 await t.run(async ctx => {
   for (let i = 0; i < 300; i++) await ctx.db.insert('marketAggregations', { brand: 'A', model: String(i), count: 2 });
   await ctx.db.insert('marketAggregations', { brand: 'Z', model: 'Wanted', category: 'motorcycle', count: 42, categoryCounts: { motorcycle: 42 }, categoryCountsReady: true });
 });
 expect(await t.query(api.listings.activeFilteredCount, { brands: ['Z', 'Z'], models: ['Wanted'] })).toBe(42);
 expect(await t.query(api.listings.activeFilteredCount, { brands: ['Z'], category: 'automobile' })).toBe(0);
 expect(await t.query(api.listings.activeFilteredCount, { models: ['Wanted'] })).toBeNull();
});
