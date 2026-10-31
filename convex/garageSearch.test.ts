/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { vehicleSearchText } from './lib/metrics';

const modules = import.meta.glob('./**/*.ts');

function playerDoc(userId: Id<'users'>) {
  return {
    userId, role: 'player' as const, displayName: 'Garaj Sahibi', username: 'garaj_sahibi',
    avatarInitials: 'GS', city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni',
    reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  };
}

function vehicleDoc(gameId: string, ownerId: Id<'players'>, brand: string, model: string) {
  const trim = 'Base';
  const year = 2024;
  return {
    gameId, brand, model, trim, year, mileage: 0, color: 'black', colorName: 'Siyah',
    fuel: 'Benzin', transmission: 'Otomatik', marketValue: 500_000, lastSalePrice: 500_000,
    rarity: 'standard', ownerType: 'player' as const, ownerId, ownerName: 'Garaj Sahibi',
    ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'player' as const, ownerId, ownerName: 'Garaj Sahibi', acquiredAt: 1, acquiredPrice: 500_000 }],
    searchText: vehicleSearchText({ brand, model, trim, year, gameId }),
    availabilityVersion: 1 as const,
    availability: { hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, updatedAt: 1 },
    createdAt: 1,
  };
}

describe('garaj araması sayfalamadan önce uygulanır', () => {
  test('rota araç kodu ilk 40 aracın dışında olsa da doğru sahiplik kaydını bulur', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run(async (ctx) => {
      await ctx.db.insert('vehicles', vehicleDoc('TARGET-51', playerId, 'Auron', 'Target'));
      for (let i = 0; i < 50; i += 1) {
        await ctx.db.insert('vehicles', vehicleDoc(`OTHER-${i}`, playerId, 'Auron', `Model${i}`));
      }
    });

    const client = t.withIdentity({ subject: userId });
    const firstPage = await client.query(api.vehicles.minePaged, {
      paginationOpts: { cursor: null, numItems: 40 },
    });
    expect(firstPage.page.map((vehicle) => vehicle.id)).not.toContain('TARGET-51');

    const byCode = await client.query(api.vehicles.minePaged, {
      query: 'TARGET-51', paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(byCode.page.map((vehicle) => [vehicle.id, vehicle.listingEligibility])).toEqual([
      ['TARGET-51', 'eligible'],
    ]);
  });

  test('küçük sayfada bile yalnız eşleşen araçlar döner, boş ara sayfa oluşmaz', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));

    await t.run(async (ctx) => {
      // 30 araç: yalnız 2 tanesi BMW; gerisi arama sonucunu "seyreltir".
      for (let i = 0; i < 30; i += 1) {
        const isBmw = i === 5 || i === 25;
        await ctx.db.insert('vehicles', vehicleDoc(
          `G-${i}`, playerId, isBmw ? 'BMW' : 'Auron', isBmw ? '3.20' : `Model${i}`,
        ));
      }
    });

    const client = t.withIdentity({ subject: userId });
    // Küçük sayfa boyutu: eski davranışta (sayfa-sonrası süzme) çoğu sayfa boş
    // dönerdi; arama indeksiyle iki BMW eksiksiz gelir.
    const seen = new Set<string>();
    let cursor: string | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const res: { page: Array<{ id: string; brand: string }>; isDone: boolean; continueCursor: string } =
        await client.query(api.vehicles.minePaged, {
          query: 'BMW', paginationOpts: { cursor, numItems: 5 },
        });
      for (const v of res.page) {
        expect(v.brand).toBe('BMW');
        seen.add(v.id);
      }
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    expect(seen).toEqual(new Set(['G-5', 'G-25']));
  });

  test('arama yoksa tüm garaj sayfalanır', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run(async (ctx) => {
      for (let i = 0; i < 12; i += 1) await ctx.db.insert('vehicles', vehicleDoc(`N-${i}`, playerId, 'Auron', `M${i}`));
    });
    const client = t.withIdentity({ subject: userId });
    let cursor: string | null = null;
    let total = 0;
    for (let guard = 0; guard < 10; guard += 1) {
      const res: { page: unknown[]; isDone: boolean; continueCursor: string } =
        await client.query(api.vehicles.minePaged, { paginationOpts: { cursor, numItems: 5 } });
      total += res.page.length;
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    expect(total).toBe(12);
  });

  test('model kodu tek başına ve farklı yazımla aranabilir', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run(async (ctx) => {
      await ctx.db.insert('vehicles', {
        ...vehicleDoc('R25', playerId, 'Yamaho', 'R25'),
        categoryLabel: 'Motosiklet',
        searchText: vehicleSearchText({ brand: 'Yamaho', model: 'R25', trim: 'Base', year: 2024, gameId: 'R25', categoryLabel: 'Motosiklet' }),
      });
      await ctx.db.insert('vehicles', vehicleDoc('MT07', playerId, 'Yamaho', 'MT-07'));
      await ctx.db.insert('vehicles', vehicleDoc('OTHER', playerId, 'Auron', 'Sedan'));
    });
    const client = t.withIdentity({ subject: userId });
    for (const [query, expectedId] of [['r 25', 'R25'], ['mt07', 'MT07'], ['yam', 'R25']] as const) {
      const result = await client.query(api.vehicles.minePaged, {
        query, paginationOpts: { cursor: null, numItems: 10 },
      });
      expect(result.page.map((vehicle) => vehicle.id)).toContain(expectedId);
    }
    const byCode = await client.query(api.vehicles.minePaged, {
      query: 'OTHER', paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(byCode.page.map((vehicle) => vehicle.id)).toEqual(['OTHER']);
    const byCategory = await client.query(api.vehicles.minePaged, {
      query: 'motosiklet', paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(byCategory.page.map((vehicle) => vehicle.id)).toEqual(['R25']);
  });

  test('eski arama alanları yenilendiğinde model kodu bulunur', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run((ctx) => ctx.db.insert('vehicles', {
      ...vehicleDoc('OLD-MT07', playerId, 'Yamaho', 'MT-07'),
      searchText: 'yamaho mt 07 base 2024',
    }));
    const first = await t.mutation(internal.migrations.backfillVehicleSearchText.run, {});
    expect(first.patched).toBe(1);
    expect((await t.mutation(internal.migrations.backfillVehicleSearchText.run, {})).patched).toBe(0);
    const result = await t.withIdentity({ subject: userId }).query(api.vehicles.minePaged, {
      query: 'mt07', paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(result.page.map((vehicle) => vehicle.id)).toEqual(['OLD-MT07']);
  });
});
