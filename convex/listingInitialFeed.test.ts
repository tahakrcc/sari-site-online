/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('ilan ilk ekran performansı', () => {
  it.each(['promoted', 'scrap'] as const)('engellenen ilk sayfadan sonra %s vitrininin devamını getirir', async (kind) => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const viewer = await ctx.db.insert('players', player(userId));
      const sellerUser = await ctx.db.insert('users', {});
      const seller = await ctx.db.insert('players', { ...player(sellerUser), username: 'blocked_seller' });
      await ctx.db.insert('listings', { ...listing('visible', { category: kind === 'scrap' ? 'scrap' : 'automobile' }), featured: true });
      for (let i = 0; i < 12; i++) await ctx.db.insert('listings', {
        ...listing(`hidden-${i}`, { category: kind === 'scrap' ? 'scrap' : 'automobile' }), featured: true, sellerId: seller,
      });
      await ctx.db.insert('playerBlocks', { blockerId: seller, blockedId: viewer, createdAt: 1 });
      return userId;
    });
    const client = t.withIdentity({ subject: userId });
    const first = await client.query(api.listings.showcasePaged, { kind, asOf: 1_000_000, paginationOpts: { numItems: 8, cursor: null } });
    expect(first.page).toEqual([]);
    expect(first.isDone).toBe(false);
    const next = await client.query(api.listings.showcasePaged, { kind, asOf: 1_000_000, paginationOpts: { numItems: 8, cursor: first.continueCursor } });
    expect(next.page.map(row => row.id)).toEqual(['visible']);
    expect(await client.query(api.listings.activeFilteredCount, {})).toBeNull();
  });

  it('süre ilerleyince biten promosyonları çıkarır, kalanları sayfalayarak sunar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let i = 0; i < 15; i++) await ctx.db.insert('listings', { ...listing(`editorial-${i}`), featured: true });
      await ctx.db.insert('listings', listing('expires', { featuredUntil: 120_000 }));
    });
    const before = await t.query(api.listings.showcasePaged, { kind: 'promoted', asOf: 60_000, paginationOpts: { numItems: 8, cursor: null } });
    expect(before.page.some(row => row.id === 'expires')).toBe(true);
    const after = await t.query(api.listings.showcasePaged, { kind: 'promoted', asOf: 120_000, paginationOpts: { numItems: 8, cursor: null } });
    expect(after.page).toHaveLength(8);
    expect(after.page.some(row => row.id === 'expires')).toBe(false);
    const next = await t.query(api.listings.showcasePaged, { kind: 'promoted', asOf: 120_000, paginationOpts: { numItems: 8, cursor: after.continueCursor } });
    expect(new Set([...after.page, ...next.page].map(row => row.id)).size).toBe(15);
  });

  it('ana sayfa süreli ve süresiz öne çıkanları gösterir; kapalı ve süresi bitmiş ilanları göstermez', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', { ...listing('editorial'), featured: true });
      await ctx.db.insert('listings', listing('paid', { featuredUntil: Date.now() + 86_400_000 }));
      await ctx.db.insert('listings', { ...listing('expired', { featuredUntil: Date.now() - 1000 }), featured: true });
      await ctx.db.insert('listings', { ...listing('closed'), featured: true, status: 'closed' });
      await ctx.db.insert('listings', listing('ordinary'));
    });
    const rows = await t.query(api.listings.listActivePromoted, {});
    expect(rows.map((row) => row.id).sort()).toEqual(['editorial', 'paid']);
    expect(rows.every((row) => row.featured)).toBe(true);
  });

  it('listeye yalnız kapağı ve favori durumunu toplu yanıt içinde ekler; detay tüm fotoğrafları korur', async () => {
    const t = convexTest(schema, modules);
    const { userId, listingGameId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', player(userId));
      const firstPhoto = await ctx.storage.store(new Blob(['cover'], { type: 'image/jpeg' }));
      const secondPhoto = await ctx.storage.store(new Blob(['detail'], { type: 'image/jpeg' }));
      const listingGameId = 'initial-feed-favorite';
      await ctx.db.insert('listings', listing(listingGameId, {
        mediaStorageIds: [firstPhoto, secondPhoto],
      }));
      const row = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      await ctx.db.patch(row!._id, { description: 'Detail only', specifications: [{ group: 'Teknik', label: 'Motor', value: '1.6' }],
        sellerDeclaration: { description: 'Beyan', bodyParts: {}, damageRecordClaim: 0, airbagClaim: 'original' } });
      await ctx.db.insert('favorites', {
        playerId,
        listingGameId,
        vehicleGameId: `vehicle-${listingGameId}`,
        title: 'Favori ilan',
        priceAtSave: 1_000_000,
        savedAt: 1,
      });
      return { userId, listingGameId };
    });

    const viewer = t.withIdentity({ subject: userId });
    const page = await viewer.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 12, cursor: null },
      sort: 'recommended',
    });
    expect(page.page).toHaveLength(1);
    expect(page.page[0]?.photoUrls).toHaveLength(1);
    expect(page.page[0]?.isFavorite).toBe(true);
    expect(page.page[0]?.description).toBeUndefined();
    expect(page.page[0]?.specifications).toBeUndefined();
    expect(page.page[0]?.sellerDeclaration).toBeUndefined();

    const detail = await viewer.query(api.listings.get, { gameId: listingGameId });
    expect(detail?.photoUrls).toHaveLength(2);
    expect(detail?.description).toBe('Detail only');
    expect(detail?.specifications).toHaveLength(1);
    expect(detail?.sellerDeclaration?.description).toBe('Beyan');
  });

  it('ilk ekran yardımcı havuzlarını güvenli küçük sınırlar içinde tutar', async () => {
    const t = convexTest(schema, modules);
    const categories = [
      'automobile', 'suv', 'electric', 'motorcycle', 'commercial', 'marine',
      'caravan', 'classic', 'scrap', 'atv', 'utv',
    ];
    await t.run(async (ctx) => {
      for (let index = 0; index < 20; index += 1) {
        await ctx.db.insert('listings', listing(`promoted-${index}`, {
          category: 'automobile',
          featuredUntil: Date.now() + 60_000 + index,
          publishedAt: index,
        }));
      }
      for (const [categoryIndex, category] of categories.entries()) {
        for (let index = 0; index < 3; index += 1) {
          await ctx.db.insert('listings', listing(`recommended-${category}-${index}`, {
            category,
            publishedAt: 1_000 + categoryIndex * 10 + index,
          }));
        }
      }
    });

    const promoted = await t.query(api.listings.listActivePromoted, {});
    const recommended = await t.query(api.listings.listActiveRecommended, { seed: 7 });
    expect(promoted).toHaveLength(8);
    expect(recommended).toHaveLength(11);
    expect(new Set(recommended.map((item) => item.category))).toEqual(new Set(categories));
  });
});

function player(userId: Id<'users'>) {
  return {
    userId,
    role: 'player' as const,
    displayName: 'İlk Ekran Oyuncusu',
    username: 'initial_feed_player',
    city: 'İstanbul',
    balance: 0,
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
    avatarInitials: 'İE',
    createdAt: 1,
  };
}

function listing(
  gameId: string,
  overrides: Partial<{
    category: string;
    featuredUntil: number;
    publishedAt: number;
    mediaStorageIds: Id<'_storage'>[];
  }> = {},
) {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: 'Test',
    model: gameId,
    trim: 'Standart',
    year: 2026,
    mileage: 0,
    price: 1_000_000,
    location: 'İstanbul',
    sellerType: 'system' as const,
    sellerId: 'system-market',
    sellerName: 'Sistem',
    sellerRating: 5,
    status: 'active' as const,
    fuel: 'Benzin',
    transmission: 'Otomatik',
    color: 'Siyah',
    category: overrides.category ?? 'automobile',
    categoryLabel: overrides.category ?? 'automobile',
    postedAtLabel: 'Şimdi',
    publishedAt: overrides.publishedAt ?? 1,
    featuredUntil: overrides.featuredUntil,
    mediaStorageIds: overrides.mediaStorageIds,
  };
}
