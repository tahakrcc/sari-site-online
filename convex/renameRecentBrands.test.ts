/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

describe('recent brand rename', () => {
  it('moves catalog, vehicle, listing, market and weekly references together', async () => {
    const t = convexTest(schema, modules);
    const { vehicleId, listingId, aggregateId, weekId } = await t.run(async (ctx) => {
      for (const [brand, model] of [
        ['Jaguar', 'F-Type'], ['Cupra', 'Formentor'], ['Alfa Romeo', 'Giulietta'],
        ['BYD', 'ATTO 3'], ['Chery', 'Tiggo 7 Pro'],
      ]) {
        await ctx.db.insert('vehicleCatalog', {
          brand, model, model3d: `test-${model}`, category: 'automobile',
          bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
          baseMarketValue: 1_000_000, createdAt: 1,
        });
      }
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: 'test-vehicle', brand: 'Jaguar', model: 'F-Type', trim: 'Standart',
        year: 2025, mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Benzin',
        transmission: 'Otomatik', marketValue: 1_000_000, lastSalePrice: 1_000_000,
        rarity: 'standard', ownerType: 'system', ownerId: 'system-market', ownerName: 'Pazar',
        ownershipHistory: [], searchText: 'jaguar f type', createdAt: 1,
      });
      for (let index = 0; index < 65; index += 1) {
        await ctx.db.insert('vehicles', {
          gameId: `extra-${index}`, brand: 'Jaguar', model: 'F-Type', trim: 'Standart',
          year: 2025, mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Benzin',
          transmission: 'Otomatik', marketValue: 1_000_000, lastSalePrice: 1_000_000,
          rarity: 'standard', ownerType: 'system', ownerId: 'system-market', ownerName: 'Pazar',
          ownershipHistory: [], createdAt: 1,
        });
      }
      const listingId = await ctx.db.insert('listings', {
        gameId: 'test-listing', vehicleGameId: 'test-vehicle', brand: 'Jaguar', model: 'F-Type',
        title: 'Jaguar F-Type', trim: 'Standart', year: 2025, mileage: 0, price: 1_000_000,
        location: 'İstanbul', sellerType: 'system', sellerId: 'system-market', sellerName: 'Pazar',
        sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
        color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: 1, searchTokens: 'jaguar f type',
      });
      const aggregateId = await ctx.db.insert('marketAggregations', { brand: 'Jaguar', model: 'F-Type', count: 1 });
      const weekId = await ctx.db.insert('weeklyBrandWeeks', {
        weekKey: 1, brands: ['Jaguar', 'Cupra'], availableAtStart: [1, 1],
        candidatePool: [{ brand: 'BYD', available: 1 }], createdAt: 1,
      });
      return { vehicleId, listingId, aggregateId, weekId };
    });
    expect(await t.mutation(internal.migrations.renameRecentBrands.start, {})).toEqual({ started: true });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await t.query(internal.migrations.renameRecentBrands.status, {}))
      .toMatchObject({ status: 'completed', stage: 28 });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(vehicleId)).toMatchObject({ brand: 'Jaguor', searchText: 'jaguor f type' });
      expect(await ctx.db.get(listingId)).toMatchObject({
        brand: 'Jaguor', title: 'Jaguor F-Type', searchTokens: 'jaguor f type',
      });
      expect(await ctx.db.get(aggregateId)).toMatchObject({ brand: 'Jaguor', count: 1 });
      expect(await ctx.db.get(weekId)).toMatchObject({
        brands: ['Jaguor', 'Cupro'], candidatePool: [{ brand: 'BVD', available: 1 }],
      });
      const rows = await ctx.db.query('vehicleCatalog').take(10);
      expect(rows.map((row) => row.brand).sort()).toEqual(['Alfa Romen', 'BVD', 'Cherio', 'Cupro', 'Jaguor']);
      const vehicles = await ctx.db.query('vehicles').collect();
      expect(vehicles).toHaveLength(66);
      expect(vehicles.every((vehicle) => vehicle.brand === 'Jaguor')).toBe(true);
    });
    expect(await t.mutation(internal.migrations.renameRecentBrands.start, {})).toEqual({ started: false });
  });
});
