/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

function playerDoc(userId: Id<'users'>, name: string, role: 'player' | 'admin' = 'player') {
  return {
    userId, role, displayName: name, username: name.toLocaleLowerCase('en-US'), avatarInitials: name.slice(0, 2),
    city: 'İstanbul', balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
    followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standart'], showcaseVehicleIds: [], createdAt: Date.now(),
  };
}

describe('fixAdminOwnershipHistory cursor tabanlı migration', () => {
  test('bayat "Sistem Pazarı" sahiplik kaydını düzeltir ve idempotenttir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const playerId = await t.run(async (ctx) => {
      const u = await ctx.db.insert('users', {});
      const pid = await ctx.db.insert('players', playerDoc(u, 'Ali'));
      await ctx.db.insert('vehicles', {
        gameId: 'FX-1', brand: 'Auron', model: 'A5', trim: 'Base', year: 2024, mileage: 0, color: 'black',
        colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 500_000, lastSalePrice: 500_000,
        rarity: 'standard', ownerType: 'player', ownerId: pid, ownerName: 'Ali',
        ownershipHistory: [{ id: 'own-1', ownerType: 'player', ownerId: pid, ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: 500_000 }],
        createdAt: now,
      });
      return pid;
    });

    const first = await t.mutation(internal.migrations.fixAdminOwnershipHistory.run, {});
    expect(first.fixed).toBe(1);
    const fixedName = await t.run(async (ctx) => {
      const v = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', 'FX-1')).unique();
      return v!.ownershipHistory[v!.ownershipHistory.length - 1].ownerName;
    });
    expect(fixedName).toBe('Ali');

    // İkinci kez çalıştırmak artık bir şey değiştirmez.
    const second = await t.mutation(internal.migrations.fixAdminOwnershipHistory.run, {});
    expect(second.fixed).toBe(0);
    expect(playerId).toBeTruthy();
  });

  test('işlemler fazı admin alıcı adını düzeltir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async (ctx) => {
      const u = await ctx.db.insert('users', { email: 'a@t.com' });
      const adminId = await ctx.db.insert('players', playerDoc(u, 'PatronAdmin', 'admin'));
      await ctx.db.insert('transactions', {
        listingGameId: 'L-1', vehicleGameId: 'V-1', buyerType: 'player', buyerId: adminId, buyerName: 'PatronAdmin',
        sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem', price: 100, source: 'listing', completedAt: now,
      });
    });
    const res = await t.mutation(internal.migrations.fixAdminOwnershipHistory.run, { phase: 'transactions' });
    expect(res.phase).toBe('done');
    expect(res.isDone).toBe(true);
    // Admin alıcı adı gerçek ad yerine kararlı takma ada çevrilir.
    const buyerName = await t.run(async (ctx) => {
      const tx = await ctx.db.query('transactions').first();
      return tx!.buyerName;
    });
    expect(buyerName).not.toBe('PatronAdmin');
  });
});
