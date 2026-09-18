/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { metricsDayKey } from './lib/metrics';

const modules = import.meta.glob('./**/*.ts');
const DAY = 24 * 60 * 60 * 1000;

function playerDoc(userId: Id<'users'>, name: string, extra: Record<string, unknown> = {}) {
  return {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('en-US'),
    avatarInitials: name.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni',
    reputationRating: 5,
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
    createdAt: Date.now(),
    ...extra,
  };
}

describe('galeri panosu sabit-sorgu istatistikleri', () => {
  test('favori sayısını listingStats sayacından, satış özetini denormalize işlemden okur', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'gallery@test.com' }));
    const galleryId = await t.run((ctx) => ctx.db.insert('players', playerDoc(userId, 'Galerici', {
      gallery: {
        id: 'gallery-1', name: 'Hız Galeri', slug: 'hiz', description: '', foundedAt: now,
        theme: 'classic', plateText: 'HZ 01', logoText: 'HZ', ownedCustomizationIds: [], equippedCustomizationIds: [],
      },
    })));

    await t.run(async (ctx) => {
      await ctx.db.insert('listings', {
        gameId: 'L1', vehicleGameId: 'V1', brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024,
        mileage: 10_000, price: 2_000_000, location: 'İstanbul', sellerType: 'player', sellerId: galleryId,
        sellerName: 'Galerici', sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
        color: 'blue', postedAtLabel: 'Şimdi', publishedAt: now,
      });
      // Favori sayacı: dashboard bunu okumalı, favorites tablosunu taramamalı.
      await ctx.db.insert('listingStats', { listingGameId: 'L1', viewCount: 42, favoriteCount: 7, lastViewedAt: now });
      // Denormalize satış: araç/ilan belgesi tekrar okunmadan başlık/marka/süre gelir.
      await ctx.db.insert('transactions', {
        listingGameId: 'L1', vehicleGameId: 'V1', buyerType: 'player', buyerId: 'buyer-1', buyerName: 'Alıcı',
        sellerType: 'player', sellerId: galleryId, sellerName: 'Galerici', price: 2_000_000, source: 'listing',
        vehicleTitle: 'Auron A5 Prime', vehicleBrand: 'Auron', listingPublishedAt: now - 2 * DAY, completedAt: now,
      });
    });

    const overview = await t.withIdentity({ subject: userId }).query(api.galleryDashboard.overview, {});
    expect(overview).not.toBeNull();
    expect(overview!.metrics.totalFavorites).toBe(7);
    expect(overview!.metrics.totalViews).toBe(42);
    expect(overview!.listings.find((l) => l.id === 'L1')?.favorites).toBe(7);
    expect(overview!.recentSales[0]?.title).toBe('Auron A5 Prime');
    expect(overview!.metrics.averageSaleDays).toBeCloseTo(2, 5);
    expect(overview!.gallery.specialties.some((s) => s.brand === 'Auron')).toBe(true);
  });
});

describe('admin panosu sayaç/indeks yolu', () => {
  test('backfill hazırsa toplamları sayaçtan, en zenginleri by_balance indeksinden, bugünü dailyMetrics\'ten okur', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'admin@test.com' }));

    const adminSessionId = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', playerDoc(adminUserId, 'AdminPlayer', { role: 'admin', balance: 0 }));
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: now + DAY });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: now, verifiedUntil: now + DAY });
      // Değişik bakiyeli oyuncular — en zengin by_balance ile bulunmalı.
      for (const [name, balance] of [['A', 500], ['B', 9_000_000], ['C', 3_000], ['D', 250_000]] as const) {
        const u = await ctx.db.insert('users', {});
        await ctx.db.insert('players', playerDoc(u, `Rich${name}`, { balance }));
      }
      await ctx.db.insert('systemMetrics', {
        key: 'global', totalPlayers: 1_234, totalAdmins: 3, totalGalleries: 12, totalVehicles: 9_999,
        playerOwnedVehicles: 8_000, activeListings: 400, systemListings: 120, openReports: 5,
        moneySupply: 12_340_000, transactionsTotal: 55_000, totalTradeVolume: 99_000_000,
        updatedAt: now, backfilledAt: now,
      });
      await ctx.db.insert('dailyMetrics', {
        dayKey: metricsDayKey(now), transactionCount: 37, transactionVolume: 4_500_000, galleryCommission: 0,
        storePurchaseCount: 9, storeCoinsGranted: 900, storeRefundCount: 1, newPlayerCount: 21, updatedAt: now,
      });
      return sessionId;
    });

    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });
    const overview = await admin.query(api.adminPanel.overview, {});
    expect(overview).not.toBeNull();
    expect(overview!.players.total).toBe(1_234);
    expect(overview!.players.newToday).toBe(21);
    expect(overview!.economy.richest[0]?.balance).toBe(9_000_000);
    expect(overview!.activity.transactions24h).toBe(37);
    expect(overview!.activity.volume24h).toBe(4_500_000);
    expect(overview!.store.purchases24h).toBe(9);
    expect(overview!.store.refunds24h).toBe(1);
  });
});
