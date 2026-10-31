import { makeFunctionReference } from 'convex/server';
/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import type { QueryCtx } from './_generated/server';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { metricsDayKey, vehicleSearchText } from './lib/metrics';
import { overview } from './galleryDashboard';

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

    await t.mutation(makeFunctionReference<'mutation', Record<string, never>, boolean>('migrations/backfillGalleryHistory:run'), {});
    await t.finishAllScheduledFunctions(() => undefined);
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

test.each(['none', 'closed', 'expired', 'active'])('only scans match candidates for active requests: %s', async status => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  const userId = await t.run(ctx => ctx.db.insert('users', {}));
  const playerId = await t.run(ctx => ctx.db.insert('players', playerDoc(userId, 'GalleryScan', {
    gallery: { id: 'g', name: 'Gallery', slug: 'gallery', description: '', foundedAt: now, theme: 'classic', plateText: '', logoText: '' },
  })));
  await t.run(async ctx => {
    if (status !== 'none') await ctx.db.insert('buyRequests', {
      galleryOwnerId: playerId, galleryName: 'Gallery', maxPrice: 200, status: status === 'closed' ? 'closed' : 'active',
      expiresAt: status === 'expired' ? now - 1 : now + DAY, createdAt: now - 8 * DAY,
    });
    for (const [id, price] of [['near', 210], ['far', 400]] as const) await ctx.db.insert('vehicles', {
      gameId: id, brand: 'Aurin', model: 'A4', trim: 'Base', year: 2024, mileage: 0, color: 'white', colorName: 'White',
      fuel: 'Benzin', transmission: 'Otomatik', marketValue: price, lastSalePrice: price, rarity: 'standard',
      ownerType: 'system', ownerId: 'system', ownerName: 'System', ownershipHistory: [], createdAt: now,
    });
  });
  await t.withIdentity({ subject: userId }).run(async ctx => {
    const scans: number[] = [];
    const query: typeof ctx.db.query = table => {
      const root = ctx.db.query(table);
      if (table === 'vehicles') {
        const take = root.take.bind(root);
        root.take = limit => { scans.push(limit); return take(limit); };
      }
      return root;
    };
    const result = await (overview as unknown as { _handler: (ctx: QueryCtx, args: FunctionArgs<typeof api.galleryDashboard.overview>) => Promise<FunctionReturnType<typeof api.galleryDashboard.overview>> })._handler({ ...ctx, db: { ...ctx.db, query } }, {});
    expect(scans).toEqual(status === 'active' ? [250] : []);
    expect(result?.matches).toHaveLength(status === 'active' ? 1 : 0);
    if (status === 'active') {
      expect(result?.matches[0].candidateCount).toBe(2);
      expect(result?.matches[0].candidates.map(row => row.vehicleGameId)).toEqual(['near', 'far']);
    }
  });
});


test('gallery candidates search beyond 250 vehicles and enforce budget, eligibility, ownership and request authorization', async () => {
 const t = convexTest(schema, modules);
 const now = Date.now();
 const data = await t.run(async ctx => {
   const user = await ctx.db.insert('users', {});
   const otherUser = await ctx.db.insert('users', {});
   const gallery = await ctx.db.insert('players', playerDoc(user, 'Gallery', { gallery: { id: 'g', name: 'Gallery', slug: 'gallery', description: '', foundedAt: now, theme: 'classic', plateText: '', logoText: '' } }));
   const owner = await ctx.db.insert('players', playerDoc(otherUser, 'Owner'));
   const request = await ctx.db.insert('buyRequests', { galleryOwnerId: gallery, galleryName: 'Gallery', brand: 'Şırnak', model: 'MT-07', minYear: 2020, maxMileage: 20000, maxPrice: 500, status: 'active', expiresAt: now + DAY, createdAt: now });
   const vehicle = (id: string) => ({ gameId: id, brand: 'Şırnak', model: 'MT-07', trim: 'Base', year: 2024, mileage: 10000, color: 'white', colorName: 'White', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 400, lastSalePrice: 400, rarity: 'standard', ownerType: 'player' as const, ownerId: owner, ownerName: 'Owner', ownershipHistory: [], createdAt: now, searchText: vehicleSearchText({ brand: 'Şırnak', model: 'MT-07', trim: 'Base', year: 2024 }) });
   for (let i = 0; i < 300; i++) await ctx.db.insert('vehicles', { ...vehicle(`noise-${i}`), brand: 'Noise', searchText: 'noise other' });
   const ids = [];
   for (let i = 0; i < 15; i++) ids.push(await ctx.db.insert('vehicles', vehicle(`match-${i}`)));
   await ctx.db.insert('vehicles', { ...vehicle('own'), ownerId: gallery });
   await ctx.db.insert('vehicles', { ...vehicle('system'), ownerType: 'system', ownerId: 'system' });
   await ctx.db.insert('vehicles', { ...vehicle('archived'), deletionArchiveState: 'pool' });
   await ctx.db.insert('vehicles', { ...vehicle('overbudget'), marketValue: 501 });
   await ctx.db.insert('vehicles', { ...vehicle('old'), year: 2010 });
   await ctx.db.insert('vehicles', { ...vehicle('high-mileage'), mileage: 20001 });
   await ctx.db.insert('vehicles', { ...vehicle('listed'), availabilityVersion: 1, availability: { hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, activeListingGameId: 'active-listing', updatedAt: now } });
   return { user, otherUser, request, owner, gallery, ids };
 });
 const client = t.withIdentity({ subject: data.user });
 const args = { requestId: data.request, paginationOpts: { cursor: null, numItems: 12 } };
 const found: string[] = [];
 let cursor: string | null = null;
 for (let i = 0; i < 10; i++) {
   const page: { page: Array<{ vehicleGameId: string }>; isDone: boolean; continueCursor: string } = await client.query(api.galleryDashboard.candidatesPaged, { ...args, paginationOpts: { cursor, numItems: 12 } });
   found.push(...page.page.map(v => v.vehicleGameId));
   if (page.isDone) break;
   cursor = page.continueCursor;
 }
 expect(new Set(found).size).toBe(15);
 expect(found.every(id => id.startsWith('match-'))).toBe(true);
 expect((await t.query(api.galleryDashboard.candidatesPaged, args)).page).toEqual([]);
 expect((await t.withIdentity({ subject: data.otherUser }).query(api.galleryDashboard.candidatesPaged, args)).page).toEqual([]);
 await t.run(ctx => ctx.db.patch(data.owner, { gallery: { id: 'other', name: 'Other', slug: 'other', description: '', foundedAt: now, theme: 'classic', plateText: '', logoText: '' } }));
 expect((await t.withIdentity({ subject: data.otherUser }).query(api.galleryDashboard.candidatesPaged, args)).page).toEqual([]);

 await t.run(async ctx => { await ctx.db.patch(data.request, { createdAt: now - 8 * DAY, expiresAt: now - 1 }); });
 expect((await client.query(api.galleryDashboard.candidatesPaged, args)).page).toEqual([]);
 await t.run(async ctx => {
   await ctx.db.patch(data.request, { expiresAt: now + DAY, brand: undefined, model: undefined });
   await ctx.db.insert('playerBlocks', { blockerId: data.gallery, blockedId: data.owner, createdAt: now });
 });
 expect((await client.query(api.galleryDashboard.candidatesPaged, args)).page).toEqual([]);
 // New overview only describes requests, even while active; candidate read is separate.
 await client.run(async ctx => {
   const query: typeof ctx.db.query = name => {
     const root = ctx.db.query(name);
     if (name === 'vehicles') root.take = () => { throw new Error('Unscoped preview scan'); };
     return root;
   };
   const result = await (overview as unknown as { _handler: (ctx: QueryCtx, args: FunctionArgs<typeof api.galleryDashboard.overview>) => Promise<FunctionReturnType<typeof api.galleryDashboard.overview>> })._handler({ ...ctx, db: { ...ctx.db, query } }, { includeCandidates: false });
   // galleryInventoryCapacity may read owner counts; no unscoped preview is issued.
   expect(result?.matches[0].candidates).toEqual([]);
 });
});


test('closed requests cannot hide an older active gallery request', async () => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  const { userId, requestId } = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    const galleryOwnerId = await ctx.db.insert('players', playerDoc(userId, 'RequestGallery', {
      gallery: { id: 'requests', name: 'Requests', slug: 'requests', description: '', foundedAt: now, theme: 'classic' },
    }));
    const base = { galleryOwnerId, galleryName: 'Requests', maxPrice: 1_000_000, expiresAt: now + DAY };
    const requestId = await ctx.db.insert('buyRequests', { ...base, status: 'active', createdAt: now - DAY });
    for (let i = 0; i < 120; i++) {
      await ctx.db.insert('buyRequests', { ...base, status: 'closed', createdAt: now + i });
    }
    return { userId, requestId };
  });
  const result = await t.withIdentity({ subject: userId }).query(api.galleryDashboard.overview, { includeCandidates: false });
  expect(result?.matches.map(match => match.requestId)).toEqual([requestId]);
  expect(result?.metrics.activeBuyRequests).toBe(1);
});
