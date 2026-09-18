/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import type { Id } from './_generated/dataModel';
import schema from './schema';
import {
  LEGACY_OWNERSHIP_WINDOW,
  recordOwnershipTransition,
} from './lib/vehicleOwnershipEvents';
import {
  ensureVehicleAvailability,
  setVehicleConditionAvailability,
} from './lib/vehicleAvailability';

const modules = import.meta.glob('./**/*.ts');

function playerDocument(userId: Id<'users'>) {
  return {
    userId,
    role: 'player' as const,
    displayName: 'Geçiş Oyuncusu',
    username: 'transition_player',
    avatarInitials: 'GO',
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: 1_700_000_000_000,
  };
}

function vehicleDocument(gameId: string, playerId: Id<'players'>) {
  return {
    gameId,
    brand: 'Aurin',
    model: 'Scale',
    trim: 'Base',
    year: 2025,
    mileage: 0,
    color: 'black',
    colorName: 'Siyah',
    fuel: 'Benzin',
    transmission: 'Otomatik',
    marketValue: 1_000_000,
    lastSalePrice: 1_000_000,
    rarity: 'standard',
    ownerType: 'player' as const,
    ownerId: playerId,
    ownerName: 'Geçiş Oyuncusu',
    deletionArchiveState: undefined,
    ownershipHistory: [
      {
        id: 'own-initial',
        ownerType: 'player' as const,
        ownerId: playerId,
        ownerName: 'Geçiş Oyuncusu',
        acquiredAt: 1,
        acquiredPrice: 1_000_000,
      },
    ],
    createdAt: 1_700_000_000_000,
  };
}

describe('sahiplik geçiş yardımcısı', () => {
  test('açık dönemi kapatır, yeni olay ekler ve eventKey ile idempotenttir', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      const vehicleId = await ctx.db.insert('vehicles', vehicleDocument('TR-1', playerId));
      const vehicle = (await ctx.db.get(vehicleId))!;

      const eventKey = 'TR-1:scrap:fixed-key';
      const first = await recordOwnershipTransition(ctx, {
        vehicle,
        eventKey,
        ownerType: 'system',
        ownerId: 'system-scrap',
        ownerName: 'Hurdalık',
        acquiredAt: 50,
        acquiredPrice: 30_000,
        source: 'scrap',
      });
      // Legacy pencerede önceki dönem kapandı, yeni dönem eklendi.
      expect(first).toHaveLength(2);
      expect(first[0].releasedAt).toBe(50);
      expect(first[1].ownerId).toBe('system-scrap');

      // Aynı eventKey ile ikinci çağrı ikinci kayıt açmaz (retry güvenli).
      await recordOwnershipTransition(ctx, {
        vehicle,
        eventKey,
        ownerType: 'system',
        ownerId: 'system-scrap',
        ownerName: 'Hurdalık',
        acquiredAt: 50,
        acquiredPrice: 30_000,
        source: 'scrap',
      });
      const events = await ctx.db
        .query('vehicleOwnershipEvents')
        .withIndex('by_vehicleGameId_and_acquiredAt', (q) => q.eq('vehicleGameId', 'TR-1'))
        .collect();
      expect(events).toHaveLength(1);
      expect(events[0].source).toBe('scrap');
    });
  });

  test('çok sayıda el değiştirmede legacy history sınırlı kalır, olay tablosu eksiksiz tutar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      const vehicleId = await ctx.db.insert('vehicles', vehicleDocument('TR-2', playerId));

      const TRANSITIONS = 40;
      for (let i = 0; i < TRANSITIONS; i += 1) {
        const vehicle = (await ctx.db.get(vehicleId))!;
        const ownershipHistory = await recordOwnershipTransition(ctx, {
          vehicle,
          eventKey: `TR-2:sale:${i}`,
          ownerType: 'system',
          ownerId: `owner-${i}`,
          ownerName: `Sahip ${i}`,
          acquiredAt: 100 + i,
          acquiredPrice: 1_000 + i,
          source: 'sale',
        });
        await ctx.db.patch(vehicleId, { ownershipHistory, ownershipEventsVersion: 1 });
      }

      const vehicle = (await ctx.db.get(vehicleId))!;
      expect(vehicle.ownershipHistory.length).toBeLessThanOrEqual(LEGACY_OWNERSHIP_WINDOW);

      const events = await ctx.db
        .query('vehicleOwnershipEvents')
        .withIndex('by_vehicleGameId_and_acquiredAt', (q) => q.eq('vehicleGameId', 'TR-2'))
        .collect();
      // Başlangıç legacy dönemi ayrı backfill ile eklenir; canlı çift-yazma her
      // geçiş için bir olay üretir → 40 dönem eksiksiz korunur (legacy pencere
      // 24 ile sınırlıyken olay tablosu kısaltmaz).
      expect(events).toHaveLength(TRANSITIONS);
    });
  });
});

describe('kondisyon uygunluk senkronu', () => {
  test('hasar sonrası hasarlı, tamir sonrası temiz bayrağı yansır', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId));
      await ctx.db.insert('vehicles', vehicleDocument('TR-3', playerId));

      // Kaza: hasarlı parça eklenir.
      await setVehicleConditionAvailability(ctx, 'TR-3', {
        damagedParts: ['hood'],
        damageVersion: 1,
        repairAttemptVersion: undefined,
        repairAttemptOutcome: undefined,
      });
      let state = (await ensureVehicleAvailability(ctx, 'TR-3')).availability;
      expect(state.hasUnrepairedDamage).toBe(true);
      expect(state.partsOnly).toBe(false);

      // Pert tamiri başarısız: parts-only olur.
      await setVehicleConditionAvailability(ctx, 'TR-3', {
        damagedParts: ['hood'],
        damageVersion: 1,
        repairAttemptVersion: 1,
        repairAttemptOutcome: 'failed',
      });
      state = (await ensureVehicleAvailability(ctx, 'TR-3')).availability;
      expect(state.partsOnly).toBe(true);

      // Başarılı tamir: hasar bayrağı temizlenir.
      await setVehicleConditionAvailability(ctx, 'TR-3', {
        damagedParts: [],
        damageVersion: 1,
        repairAttemptVersion: 1,
        repairAttemptOutcome: 'success',
      });
      state = (await ensureVehicleAvailability(ctx, 'TR-3')).availability;
      expect(state.hasUnrepairedDamage).toBe(false);
      expect(state.partsOnly).toBe(false);
    });
  });
});
