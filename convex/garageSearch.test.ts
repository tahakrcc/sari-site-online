/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { normalizeSearchText } from '../shared/search';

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
    searchText: normalizeSearchText(`${brand} ${model} ${trim} ${year}`),
    availabilityVersion: 1 as const,
    availability: { hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, updatedAt: 1 },
    createdAt: 1,
  };
}

describe('garaj araması sayfalamadan önce uygulanır', () => {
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
});
