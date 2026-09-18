/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { INSPECTION_DURATION_MS, INSPECTION_REPORT_VALIDITY_MS } from '../shared/inspection';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, name: string, balance = 100_000) {
  return {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('tr'),
    city: 'İstanbul',
    balance,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Üye',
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
    profileFrame: 'default',
    unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [],
    avatarInitials: name.slice(0, 2).toUpperCase(),
    createdAt: Date.now(),
  };
}

async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-15T09:00:00.000Z'));
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const buyerUserId = await ctx.db.insert('users', {});
    const otherUserId = await ctx.db.insert('users', {});
    const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Alıcı'));
    await ctx.db.insert('players', playerDocument(otherUserId, 'Diğer'));
    await ctx.db.insert('vehicles', {
      gameId: 'SSO-INSP-0001',
      brand: 'Test',
      model: 'Sedan',
      trim: 'Premium',
      year: 2024,
      mileage: 12_000,
      color: 'white',
      colorName: 'Beyaz',
      fuel: 'Benzin',
      transmission: 'Otomatik',
      marketValue: 1_000_000,
      lastSalePrice: 1_000_000,
      rarity: 'standard',
      ownerType: 'system',
      ownerId: 'system-market',
      ownerName: 'Sistem Pazarı',
      ownershipHistory: [{
        id: 'ownership-insp-1',
        ownerType: 'system',
        ownerId: 'system-market',
        ownerName: 'Sistem Pazarı',
        acquiredAt: Date.now() - 1000,
        acquiredPrice: 1_000_000,
      }],
      createdAt: Date.now(),
    });
    const listingId = await ctx.db.insert('listings', {
      gameId: 'listing-inspection-1',
      vehicleGameId: 'SSO-INSP-0001',
      title: 'Test Sedan Premium',
      brand: 'Test',
      model: 'Sedan',
      trim: 'Premium',
      year: 2024,
      mileage: 12_000,
      price: 1_000_000,
      location: 'İstanbul, Kadıköy',
      sellerType: 'system',
      sellerId: 'system-market',
      sellerName: 'Sistem Pazarı',
      sellerRating: 5,
      status: 'active',
      fuel: 'Benzin',
      transmission: 'Otomatik',
      color: 'white',
      rarity: 'standard',
      postedAtLabel: 'Bugün',
      publishedAt: Date.now(),
    });
    return { buyerUserId, otherUserId, buyerId, listingId };
  });
  return {
    t,
    ...ids,
    buyer: t.withIdentity({ subject: ids.buyerUserId }),
    other: t.withIdentity({ subject: ids.otherUserId }),
  };
}

afterEach(() => vi.useRealTimers());

describe('ekspertiz tamamlama akışı', () => {
  it('ilan işlem sırasında kapansa da raporu üretir ve ücreti yalnızca bir kez düşer', async () => {
    const { t, buyer, buyerId, listingId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    expect(request.requestId).not.toBeNull();
    expect((await t.run((ctx) => ctx.db.get(buyerId)))?.balance).toBe(100_000);

    await expect(buyer.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    })).rejects.toThrow('henüz tamamlanmadı');

    vi.setSystemTime(request.readyAt);
    await t.run((ctx) => ctx.db.patch(listingId, { status: 'closed' }));
    const completed = await Promise.all([
      buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! }),
      buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! }),
    ]);

    expect(completed[0]).toEqual(completed[1]);
    const state = await t.run(async (ctx) => ({
      player: await ctx.db.get(buyerId),
      reports: await ctx.db.query('inspections').withIndex('by_listing_requester', (q) => q.eq('listingGameId', 'listing-inspection-1').eq('requestedBy', buyerId)).take(5),
      requests: await ctx.db.query('inspectionRequests').withIndex('by_listingGameId_and_requestedBy', (q) => q.eq('listingGameId', 'listing-inspection-1').eq('requestedBy', buyerId)).take(5),
    }));
    expect(state.reports).toHaveLength(1);
    expect(state.requests).toHaveLength(0);
    expect(state.player?.balance).toBe(92_500);
  });

  it('başka oyuncunun başlangıç kaydını kabul etmez', async () => {
    const { buyer, other } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    await expect(other.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    })).rejects.toThrow('ait değil');
  });

  it('raporu 24 saat geçerli tutar ve geçerli raporu yeniden ücretlendirmez', async () => {
    const { t, buyer, buyerId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    const first = await buyer.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    });
    const duplicate = await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1' });
    expect(duplicate).toBe(first);
    expect((await t.run((ctx) => ctx.db.get(buyerId)))?.balance).toBe(92_500);

    const reports = await buyer.query(api.inspections.myReportsPaged, {
      paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(reports.page[0].expiresAt - new Date(reports.page[0].inspectedAt).getTime()).toBe(INSPECTION_REPORT_VALIDITY_MS);
    expect(request.readyAt - request.startedAt).toBe(INSPECTION_DURATION_MS);
  });
});
