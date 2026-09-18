/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

function playerDoc(userId: Id<'users'>) {
  return {
    userId, role: 'player' as const, displayName: 'Detay', username: 'detay', avatarInitials: 'DT',
    city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0,
    totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
    unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  };
}

const condition = {
  enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, paintedParts: [], replacedParts: [],
  damageRecord: 0, airbagStatus: 'original', mileageVerified: true, overallPercent: 90,
};

describe('ilan detayı tek-ilan sorguları', () => {
  test('myInspectionForListing yalnız ilgili ilanın raporunu döner', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run(async (ctx) => {
      // Dikkat dağıtıcı: başka ilanlara ait raporlar.
      for (let i = 0; i < 5; i += 1) {
        await ctx.db.insert('inspections', { listingGameId: `OTHER-${i}`, vehicleGameId: `V-${i}`, requestedBy: playerId, fee: 7_500, inspectedAt: 100 + i, condition });
      }
      await ctx.db.insert('inspections', { listingGameId: 'TARGET', vehicleGameId: 'VT', requestedBy: playerId, fee: 9_000, inspectedAt: 1_000, condition });
    });
    const client = t.withIdentity({ subject: userId });
    const hit = await client.query(api.inspections.myInspectionForListing, { listingGameId: 'TARGET' });
    expect(hit?.listingId).toBe('TARGET');
    expect(hit?.vehicleId).toBe('VT');
    const miss = await client.query(api.inspections.myInspectionForListing, { listingGameId: 'NONE' });
    expect(miss).toBeNull();
  });

  test('myPriceAlertForListing yalnız ilgili ilanın alarmını döner', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId)));
    await t.run(async (ctx) => {
      for (let i = 0; i < 5; i += 1) {
        await ctx.db.insert('priceAlerts', { playerId, listingGameId: `OTHER-${i}`, vehicleGameId: `V-${i}`, title: 'x', targetPrice: 1_000, active: true, createdAt: 100 + i });
      }
      await ctx.db.insert('priceAlerts', { playerId, listingGameId: 'TARGET', vehicleGameId: 'VT', title: 'Hedef', targetPrice: 500_000, active: true, createdAt: 1_000 });
    });
    const client = t.withIdentity({ subject: userId });
    const hit = await client.query(api.watchlist.myPriceAlertForListing, { listingGameId: 'TARGET' });
    expect(hit?.listingId).toBe('TARGET');
    expect(hit?.targetPrice).toBe(500_000);
    expect(hit?.active).toBe(true);
    const miss = await client.query(api.watchlist.myPriceAlertForListing, { listingGameId: 'NONE' });
    expect(miss).toBeNull();
  });
});
