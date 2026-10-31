/// <reference types="vite/client" />
import { afterEach, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from '../schema';
import { modules } from '../test.setup';
import { internal } from '../_generated/api';

afterEach(() => vi.useRealTimers());

const market = (brand: string, price: number) => ({
  brand, price, previousClose: price, dayKey: '2026-10-31', totalVolume: 100,
  lastCandledVolume: 80, history: Array(24).fill(price), lastTickAt: 0,
  updatedAt: 0, formulaVersion: 6,
});

it('merges brand aliases without losing a holder’s quoted value or duplicate watch settings', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-31T10:00:00Z'));
  const t = convexTest(schema, modules);
  const playerId = await t.run(async ctx => {
    for (const [brand, price] of [['Chevrol', 4800], ['Chevron', 4800], ['Benetto', 6000], ['Beneto', 1000]] as const) {
      await ctx.db.insert('brandMarkets', market(brand, price));
    }
    const id = await ctx.db.insert('players', {
      userId: await ctx.db.insert('users', {}), username: 'holder', displayName: 'Holder',
      role: 'player', avatarInitials: 'H', avatarStyle: 'driver', city: 'İstanbul',
      balance: 100, xp: 0, level: 3, levelTitle: 'Yeni', reputationRating: 5,
      reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
      followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: ['standard'],
      showcaseVehicleIds: [], createdAt: 0,
    });
    await ctx.db.insert('brandPositions', { playerId: id, brand: 'Benetto', quantity: 2, costBasis: 12000, updatedAt: 0 });
    await ctx.db.insert('brandPositions', { playerId: id, brand: 'Beneto', quantity: 11, costBasis: 11000, updatedAt: 0 });
    await ctx.db.insert('brandWatchlists', { playerId: id, brand: 'Benetto', favorite: true, alertsEnabled: false, updatedAt: 0 });
    await ctx.db.insert('brandWatchlists', { playerId: id, brand: 'Beneto', favorite: false, alertsEnabled: true, alertTargetPrice: 1100, alertDirection: 'up', updatedAt: 1 });
    await ctx.db.insert('marketBrandAggregations', { brand: 'Benetto', count: 3, updatedAt: 0 });
    await ctx.db.insert('marketBrandAggregations', { brand: 'Beneto', count: 2, updatedAt: 0 });
    await ctx.db.insert('listingSellerBrandStats', { sellerId: 'seller', brand: 'Benetto', activeCount: 3, rareCount: 1, consignmentCount: 0 });
    await ctx.db.insert('listingSellerBrandStats', { sellerId: 'seller', brand: 'Beneto', activeCount: 2, rareCount: 0, consignmentCount: 1 });
    await ctx.db.insert('galleryBrandRanks', { ownerId: 'seller', brand: 'Benetto', sales: 3 });
    await ctx.db.insert('galleryBrandRanks', { ownerId: 'seller', brand: 'Beneto', sales: 2 });
    await ctx.db.insert('vehicleCatalog', { brand: 'Beneto', model: 'Oceanis 46.1', model3d: 'beneto-oceanis-46-1', category: 'marine', bodyType: 'Tekne', defaultFuel: 'Dizel', defaultTransmission: 'Otomatik', baseMarketValue: 22000000, createdAt: 0 });
    return id;
  });
  expect(await t.mutation(internal.migrations.mergeBrandAliases.start, {})).toEqual({ started: true });
  await t.finishAllScheduledFunctions(() => vi.runAllTimers());
  expect((await t.query(internal.migrations.mergeBrandAliases.status, {}))?.status).toBe('completed');
  await t.run(async ctx => {
    const player = await ctx.db.get(playerId);
    const positions = await ctx.db.query('brandPositions').withIndex('by_player', q => q.eq('playerId', playerId)).collect();
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({ brand: 'Benetto', quantity: 3, costBasis: 18000 });
    expect(player?.balance).toBe(5100);
    expect(positions[0].quantity * 6000 + player!.balance).toBe(2 * 6000 + 11 * 1000 + 100);
    const watches = await ctx.db.query('brandWatchlists').withIndex('by_player', q => q.eq('playerId', playerId)).collect();
    expect(watches).toHaveLength(1);
    expect(watches[0]).toMatchObject({ brand: 'Benetto', favorite: true, alertsEnabled: true, alertTargetPrice: 6600 });
    const markets = await ctx.db.query('brandMarkets').withIndex('by_brand').collect();
    expect(markets.map(row => row.brand).sort()).toEqual(['Benetto', 'Chevrol']);
    expect(await ctx.db.query('brandMarketRepairArchives').collect()).toHaveLength(2);
    expect(await ctx.db.query('brandAliasPositionConversions').collect()).toMatchObject([
      { oldBrand: 'Beneto', newBrand: 'Benetto', originalQuantity: 11, convertedQuantity: 1, cash: 5000 },
    ]);
    expect((await ctx.db.query('vehicleCatalog').first())?.brand).toBe('Benetto');
    expect(await ctx.db.query('marketBrandAggregations').collect()).toMatchObject([{ brand: 'Benetto', count: 5 }]);
    expect(await ctx.db.query('listingSellerBrandStats').collect()).toMatchObject([{ brand: 'Benetto', activeCount: 5, rareCount: 1, consignmentCount: 1 }]);
    expect(await ctx.db.query('galleryBrandRanks').collect()).toMatchObject([{ brand: 'Benetto', sales: 5 }]);
  });
});
