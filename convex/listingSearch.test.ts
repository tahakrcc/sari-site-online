/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { buildListingSearchTokens } from '../shared/search';

const modules = import.meta.glob('./**/*.*s');

describe('akıllı ilan araması', () => {
  it('Türkçe karaktersiz ve sırası farklı ayrıntılı terimleri bulur', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const fields = ['SSO-SEARCH-0001', 'BMV', '3.20i', 'M Sport', 2020, 'Otomatik', 'İstanbul, Kadıköy', 'Sarı Galeri'];
      await ctx.db.insert('listings', {
        gameId: 'SSO-SEARCH-0001', vehicleGameId: 'SSO-VEHICLE-0001', title: 'BMV 3.20i M Sport',
        brand: 'BMV', model: '3.20i', trim: 'M Sport', year: 2020, mileage: 45_000, price: 2_500_000,
        location: 'İstanbul, Kadıköy', sellerType: 'player', sellerId: 'seller', sellerName: 'Sarı Galeri',
        sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Siyah',
        postedAtLabel: 'Şimdi', publishedAt: 1, searchTokens: buildListingSearchTokens(fields),
      });
    });

    const result = await t.query(api.listings.searchGlobal, { query: 'istanbul 2020 otomatik bmv' });
    expect(result.map((listing) => listing.id)).toEqual(['SSO-SEARCH-0001']);
  });

  it('arama metni olmayan eski ilanda tam ilan numarasını bulur', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', {
        gameId: 'SSO-EXACT-0001', vehicleGameId: 'SSO-VEHICLE-0002', brand: 'Test', model: 'Araç', trim: 'Baz',
        year: 2024, mileage: 10, price: 1, location: 'Ankara', sellerType: 'system', sellerId: 'system-market',
        sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Manuel',
        color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: 1,
      });
    });

    const result = await t.query(api.listings.searchGlobal, { query: 'sso-exact-0001' });
    expect(result.map((listing) => listing.id)).toEqual(['SSO-EXACT-0001']);
    const page = await t.query(api.listings.searchGlobalPaged, {
      query: 'sso-exact-0001', paginationOpts: { cursor: null, numItems: 30 },
    });
    expect(page.page.map((listing) => listing.id)).toEqual(['SSO-EXACT-0001']);
    expect(page.isDone).toBe(true);
  });

  it('marka yazmadan model kodunun bitişik veya ayrık biçimini bulur', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', {
        gameId: 'SSO-MT07', vehicleGameId: 'VEH-MT07', title: 'Yamaho MT-07 Standart',
        brand: 'Yamaho', model: 'MT-07', trim: 'Standart', year: 2024, mileage: 100,
        price: 420_000, location: 'İzmir', sellerType: 'system', sellerId: 'system-market',
        sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', fuel: 'Benzin',
        transmission: 'Manuel', color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: 1,
        searchTokens: buildListingSearchTokens(['Yamaho', 'MT-07', 'Standart']),
      });
    });
    expect((await t.query(api.listings.searchGlobal, { query: 'mt07' })).map((row) => row.id)).toEqual(['SSO-MT07']);
    expect((await t.query(api.listings.searchGlobal, { query: 'mt 07' })).map((row) => row.id)).toEqual(['SSO-MT07']);
  });

  it('model ve ters marka sırasını büyük sonuç kümesinde sayfa sayfa getirir', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let index = 0; index < 521; index += 1) {
        await ctx.db.insert('listings', {
          gameId: `SSO-R25-${index}`, vehicleGameId: `VEH-R25-${index}`,
          title: 'Yamaho R25 Standart', brand: 'Yamaho', model: 'R25', trim: 'Standart',
          year: 2024, mileage: index, price: 400_000, location: 'İzmir',
          sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı',
          sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Manuel',
          color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: index,
          searchTokens: buildListingSearchTokens(['Yamaho', 'R25', 'Standart']),
        });
      }
    });
    // Eski API, yayınlanmış istemcilerin sözleşmesi gereği 100 ilanda kalır.
    expect(await t.query(api.listings.searchGlobal, { query: 'R25' })).toHaveLength(100);
    expect(await t.query(api.listings.searchGlobal, { query: 'R25 Yamaho' })).toHaveLength(100);
    for (const query of ['R25', 'R25 Yamaho', 'Yamaho R25']) {
      const ids: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      while (true) {
        const page: { page: { id: string }[]; isDone: boolean; continueCursor: string } = await t.query(api.listings.searchGlobalPaged, {
          query, paginationOpts: { cursor, numItems: 30 },
        });
        expect(page.page.length).toBeLessThanOrEqual(30);
        ids.push(...page.page.map((listing) => listing.id));
        pages += 1;
        expect(pages).toBeLessThanOrEqual(30);
        if (page.isDone) break;
        cursor = page.continueCursor;
      }
      expect(pages).toBeGreaterThan(1);
      expect(ids).toHaveLength(521);
      expect(new Set(ids).size).toBe(521);
    }
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'R25', paginationOpts: { cursor: null, numItems: 51 },
    })).rejects.toThrow('1-50');
  });

  it('metin ve ayrıntılı filtreleri tüm arama sayfalarında uygular', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', searchListing('wrong-brand', 100, 1, { brand: 'Başka' }));
      await ctx.db.insert('listings', searchListing('wrong-model', 110, 2, { model: 'Başka' }));
      await ctx.db.insert('listings', searchListing('wrong-location', 120, 3, { location: 'Ankara' }));
      await ctx.db.insert('listings', searchListing('wrong-category', 130, 4, { category: 'marine' }));
      await ctx.db.insert('listings', searchListing('wrong-text', 140, 5, { title: 'Yamaho R25 Standart' }));
      // Eski otomobil kayıtlarında kategori alanı bulunmayabilir.
      await ctx.db.insert('listings', searchListing('visible', 150, 6, { category: undefined }));
      await ctx.db.insert('listings', searchListing('above-max', 500, 7));
      await ctx.db.insert('listings', searchListing('visible-2', 160, 8));
      await ctx.db.insert('listings', searchListing('visible-3', 170, 9));
    });
    const args = {
      query: 'sport', category: 'automobile',
      brands: ['Yamaho'], models: ['R25'], locationQuery: 'İstanbul',
      minPrice: 100, maxPrice: 200,
    };
    let cursor: string | null = null;
    const seen: string[] = [];
    for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
      const page: { page: { id: string }[]; isDone: boolean; continueCursor: string } =
        await t.query(api.listings.searchGlobalPaged, { ...args, paginationOpts: { cursor, numItems: 2 } });
      seen.push(...page.page.map((row) => row.id));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(new Set(seen)).toEqual(new Set(['visible', 'visible-2', 'visible-3']));
    const first = await t.query(api.listings.searchGlobalPaged, { ...args, paginationOpts: { cursor: null, numItems: 2 } });
    expect(first.page).toHaveLength(2);
    expect(first.isDone).toBe(false);
    const second = await t.query(api.listings.searchGlobalPaged, { ...args, paginationOpts: { cursor: first.continueCursor, numItems: 2 } });
    expect(second.page).toHaveLength(1);
    expect(second.isDone).toBe(true);
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'sport', sort: 'priceLow' as 'recommended', paginationOpts: { cursor: null, numItems: 2 },
    })).rejects.toThrow();
  });

  it('engellenen satıcılar sayfayı seyrelttiğinde sonraki görünür ilanları kaybetmez', async () => {
    const t = convexTest(schema, modules);
    const playerDoc = (userId: Id<'users'>, username: string) => ({
      userId, role: 'player' as const, displayName: username, username,
      avatarInitials: 'OY', city: 'İzmir', balance: 0, xp: 0, level: 1, levelTitle: 'Yeni',
      reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
      followingPlayerIds: [], achievements: [], profileFrame: 'standard',
      unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: 1,
    });
    const { viewerUserId, visibleIds } = await t.run(async (ctx) => {
      const viewerUserId = await ctx.db.insert('users', {});
      const blockedUserId = await ctx.db.insert('users', {});
      const visibleUserId = await ctx.db.insert('users', {});
      const viewerId = await ctx.db.insert('players', playerDoc(viewerUserId, 'viewer'));
      const blockedId = await ctx.db.insert('players', playerDoc(blockedUserId, 'blocked'));
      const visibleId = await ctx.db.insert('players', playerDoc(visibleUserId, 'visible'));
      await ctx.db.insert('playerBlocks', { blockerId: viewerId, blockedId, createdAt: 1 });
      const visibleIds: string[] = [];
      for (let index = 0; index < 18; index += 1) {
        const visible = index >= 13;
        const gameId = `SSO-R25-${visible ? 'VISIBLE' : 'BLOCKED'}-${index}`;
        await ctx.db.insert('listings', {
          gameId, vehicleGameId: `VEH-R25-${index}`, title: 'Yamaho R25 Standart',
          brand: 'Yamaho', model: 'R25', trim: 'Standart', year: 2024,
          mileage: index, price: 400_000, location: 'İzmir', sellerType: 'player',
          sellerId: visible ? visibleId : blockedId, sellerName: visible ? 'visible' : 'blocked',
          sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Manuel',
          color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: index,
          searchTokens: buildListingSearchTokens(['Yamaho', 'R25', 'Standart']),
        });
        if (visible) visibleIds.push(gameId);
      }
      return { viewerUserId, visibleIds };
    });
    const client = t.withIdentity({ subject: viewerUserId });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    let emptyPageBeforeVisible = false;
    while (true) {
      const result: { page: { id: string }[]; isDone: boolean; continueCursor: string } =
        await client.query(api.listings.searchGlobalPaged, {
          query: 'R25', paginationOpts: { cursor, numItems: 3 },
        });
      if (!seen.length && !result.page.length && !result.isDone) emptyPageBeforeVisible = true;
      seen.push(...result.page.map((listing) => listing.id));
      pages += 1;
      expect(pages).toBeLessThanOrEqual(10);
      if (result.isDone) break;
      cursor = result.continueCursor;
    }
    expect(pages).toBeGreaterThan(1);
    expect(emptyPageBeforeVisible).toBe(true);
    expect(new Set(seen)).toEqual(new Set(visibleIds));
  });

  it('aşırı uzun arama ölçütleriyle büyük filtre ifadesi oluşturmaz', async () => {
    const t = convexTest(schema, modules);
    const paginationOpts = { cursor: null, numItems: 30 };
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'a'.repeat(121), paginationOpts,
    })).rejects.toThrow('çok uzun');
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'R25', locationQuery: 'İ'.repeat(121), paginationOpts,
    })).rejects.toThrow('çok uzun');
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'R25', brands: Array.from({ length: 101 }, (_, index) => `Marka ${index}`), paginationOpts,
    })).rejects.toThrow('Çok fazla marka');
    await expect(t.query(api.listings.searchGlobalPaged, {
      query: 'R25', models: ['M'.repeat(81)], paginationOpts,
    })).rejects.toThrow('Çok fazla marka');
  });
});

function searchListing(
  gameId: string,
  price: number,
  publishedAt: number,
  overrides: Partial<{
    brand: string; model: string; title: string; location: string;
    category: string | undefined; searchTokens: string | undefined;
  }> = {},
) {
  return {
    gameId, vehicleGameId: `VEH-${gameId}`, title: overrides.title ?? 'Yamaho R25 Sport',
    brand: overrides.brand ?? 'Yamaho', model: overrides.model ?? 'R25', trim: 'Standart',
    year: 2024, mileage: 100, price, location: overrides.location ?? 'İstanbul, Kadıköy',
    category: overrides.category, sellerType: 'system' as const, sellerId: 'system-market',
    sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active' as const,
    fuel: 'Benzin', transmission: 'Manuel', color: 'Siyah', postedAtLabel: 'Şimdi',
    publishedAt, searchTokens: overrides.searchTokens ?? buildListingSearchTokens([overrides.title ?? 'Yamaho R25 Sport', overrides.brand ?? 'Yamaho', overrides.model ?? 'R25']),
  };
}
