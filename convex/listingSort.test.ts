/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('ilan havuzu sıralaması', () => {
  it('toplu sistem ilanları arasında oyuncu ilanlarını bağımsız ve eksiksiz sayfalar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let index = 0; index < 40; index += 1) {
        await ctx.db.insert('listings', listing(`tovas-${index}`, 500_000, 1000 + index, { model: 'Tovas' }));
      }
      for (let index = 0; index < 5; index += 1) {
        await ctx.db.insert('listings', { ...listing(`player-${index}`, 600_000, 100 + index), sellerType: 'player', sellerId: `player-${index}` });
      }
    });
    const args = { sort: 'recommended' as const, sellerType: 'player' as const };
    const first = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { numItems: 2, cursor: null } });
    const second = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { numItems: 3, cursor: first.continueCursor } });
    expect([...first.page, ...second.page].map((item) => item.id)).toEqual(['player-4', 'player-3', 'player-2', 'player-1', 'player-0']);
    expect(second.isDone).toBe(true);
    const system = await t.query(api.listings.listActivePaged, { sort: 'recommended', sellerType: 'system', paginationOpts: { numItems: 3, cursor: null } });
    expect(system.page.map((item) => item.model)).toEqual(['Tovas', 'Tovas', 'Tovas']);
    const filtered = await t.query(api.listings.listActivePaged, {
      sort: 'recommended', sellerType: 'player', category: 'automobile', brands: ['Test'], minPrice: 600_000,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(filtered.page).toHaveLength(5);
  });
  it.each(['admin', 'owner'] as const)('allows %s to paginate oldest listings with filters', async (role) => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDoc(userId, role));
      // Insert out of chronological order to test publishedAt, not creation time.
      await ctx.db.insert('listings', listing('new', 2_000_000, 300));
      await ctx.db.insert('listings', listing('closed', 2_000_000, 10, { status: 'closed' }));
      await ctx.db.insert('listings', listing('other-category', 2_000_000, 20, { category: 'marine' }));
      await ctx.db.insert('listings', listing('other-price', 1, 30));
      await ctx.db.insert('listings', listing('old', 2_000_000, 100));
      await ctx.db.insert('listings', listing('middle', 2_000_000, 200, { featured: true }));
      return userId;
    });
    const actor = t.withIdentity({ subject: userId });
    const args = { sort: 'oldest' as const, category: 'automobile', minPrice: 1_000_000 };
    const first = await actor.query(api.listings.listActivePaged, { ...args, paginationOpts: { numItems: 2, cursor: null } });
    expect(first.page.map(item => item.id)).toEqual(['old', 'middle']);
    const second = await actor.query(api.listings.listActivePaged, { ...args, paginationOpts: { numItems: 2, cursor: first.continueCursor } });
    expect(second.page.map(item => item.id)).toEqual(['new']);
    expect(second.isDone).toBe(true);
  });

  it('rejects oldest sort for anonymous and ordinary accounts, including after demotion', async () => {
    const t = convexTest(schema, modules);
    const args = { sort: 'oldest' as const, paginationOpts: { numItems: 2, cursor: null } };
    await expect(t.query(api.listings.listActivePaged, args)).rejects.toThrow('yalnızca yöneticilere');
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId, 'admin'));
      return { userId, playerId };
    });
    const actor = t.withIdentity({ subject: ids.userId });
    await expect(actor.query(api.listings.listActivePaged, args)).resolves.toMatchObject({ page: [] });
    await t.run(ctx => ctx.db.patch(ids.playerId, { role: 'player' }));
    await expect(actor.query(api.listings.listActivePaged, args)).rejects.toThrow('yalnızca yöneticilere');
    await expect(actor.query(api.listings.listActivePaged, { ...args, sort: 'newest' })).resolves.toMatchObject({ page: [] });
  });

  it('fiyat sırasını sayfalama öncesinde tüm aktif havuza uygular', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('expensive-promoted', 9_000_000, 100, { featured: true }));
      await ctx.db.insert('listings', listing('middle', 4_000_000, 200));
      await ctx.db.insert('listings', listing('cheapest', 1_000_000, 300));
      await ctx.db.insert('listings', listing('cheap', 2_000_000, 400));
      await ctx.db.insert('listings', listing('closed-low', 1, 500, { status: 'closed' }));
    });

    const first = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 2, cursor: null },
      sort: 'priceLow',
    });
    expect(first.page.map((item) => item.id)).toEqual(['cheapest', 'cheap']);

    const second = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 2, cursor: first.continueCursor },
      sort: 'priceLow',
    });
    expect(second.page.map((item) => item.id)).toEqual(['middle', 'expensive-promoted']);

    const descending = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 2, cursor: null },
      sort: 'priceHigh',
    });
    expect(descending.page.map((item) => item.id)).toEqual(['expensive-promoted', 'middle']);
  });

  it('en yeni sırasını yayın zamanına göre ve filtrelerle birlikte uygular', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('old-auto', 1_500_000, 100, { category: 'automobile', location: 'İstanbul, Kadıköy' }));
      await ctx.db.insert('listings', listing('new-marine', 8_000_000, 500, { category: 'marine', location: 'İstanbul, Beşiktaş' }));
      await ctx.db.insert('listings', listing('new-auto', 2_000_000, 400, { category: 'automobile', location: 'İstanbul, Şişli' }));
      await ctx.db.insert('listings', listing('middle-auto', 1_750_000, 300, { category: 'automobile', location: 'Ankara, Çankaya' }));
    });

    const newestAutosInIstanbul = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 10, cursor: null },
      sort: 'newest',
      category: 'automobile',
      locationQuery: 'İstanbul',
    });
    expect(newestAutosInIstanbul.page.map((item) => item.id)).toEqual(['new-auto', 'old-auto']);

    const lowToHighAutos = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 10, cursor: null },
      sort: 'priceLow',
      category: 'automobile',
      minPrice: 1_600_000,
    });
    expect(lowToHighAutos.page.map((item) => item.id)).toEqual(['middle-auto', 'new-auto']);
  });

  it('kategori ve tek model filtresini hem tarih hem fiyat indeksinde korur', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('old-target', 2_000_000, 100, { category: 'automobile', model: 'Target' }));
      await ctx.db.insert('listings', listing('new-other', 1_000_000, 300, { category: 'automobile', model: 'Other' }));
      await ctx.db.insert('listings', listing('new-target', 1_500_000, 200, { category: 'automobile', model: 'Target' }));
    });

    const newest = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 10, cursor: null },
      sort: 'newest',
      category: 'automobile',
      models: ['Target'],
    });
    expect(newest.page.map((item) => item.id)).toEqual(['new-target', 'old-target']);

    const price = await t.query(api.listings.listActivePaged, {
      paginationOpts: { numItems: 10, cursor: null },
      sort: 'priceLow',
      category: 'automobile',
      models: ['Target'],
    });
    expect(price.page.map((item) => item.id)).toEqual(['new-target', 'old-target']);
  });
});

function listing(
  gameId: string,
  price: number,
  publishedAt: number,
  overrides: Partial<{
    featured: boolean;
    status: 'active' | 'closed';
    category: string;
    location: string;
    model: string;
    brand: string;
  }> = {},
) {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: overrides.brand ?? 'Test',
    model: overrides.model ?? 'Model',
    trim: 'Standart',
    year: 2026,
    mileage: 0,
    price,
    location: overrides.location ?? 'İstanbul',
    sellerType: 'system' as const,
    sellerId: 'system-market',
    sellerName: 'Sistem',
    sellerRating: 5,
    status: overrides.status ?? 'active' as const,
    featured: overrides.featured,
    fuel: 'Benzin',
    transmission: 'Otomatik',
    color: 'Siyah',
    category: overrides.category ?? 'automobile',
    categoryLabel: overrides.category ?? 'automobile',
    postedAtLabel: 'Şimdi',
    publishedAt,
  };
}

function playerDoc(userId: import('./_generated/dataModel').Id<'users'>, role: 'player' | 'admin' | 'owner') {
  return { userId, role, displayName: 'Test', username: 'test', avatarInitials: 'TE', city: 'İstanbul', balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now() };
}


describe('bounded market scans', () => {
  it.each(['newest', 'priceLow', 'priceHigh'] as const)('bounds sparse multi-filter %s scans without losing later results', async sort => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let i = 0; i < 310; i++) await ctx.db.insert('listings', listing(`noise-${i}`, 1000 + i, 1000 + i, { brand: 'Noise', model: 'Other' }));
      await ctx.db.insert('listings', listing('wanted-a', sort === 'priceLow' ? 5000 : 5, 5, { brand: 'Target', model: 'Match' }));
      await ctx.db.insert('listings', listing('wanted-b', sort === 'priceLow' ? 5001 : 6, 6, { brand: 'Second', model: 'Match' }));
      await ctx.db.insert('listings', listing('closed-match', 1, 1, { brand: 'Target', model: 'Match', status: 'closed' }));
    });
    const args = { sort, brands: ['Target', 'Second'], models: ['Match', 'Alternate'], paginationOpts: { cursor: null, numItems: 20 } };
    const first = await t.query(api.listings.listActivePaged, args);
    expect(first.page).toEqual([]);
    expect(first.isDone).toBe(false);
    expect(first.pageStatus).toBe('SplitRequired');
    expect(first.splitCursor).toBeTruthy();
    const ids: string[] = [];
    let cursor = first.continueCursor;
    for (let i = 0; i < 5; i++) {
      const page = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { cursor, numItems: 20 } });
      ids.push(...page.page.map(v => v.id));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(ids).toEqual(sort === 'priceLow' ? ['wanted-a', 'wanted-b'] : ['wanted-b', 'wanted-a']);
  });
  it('preserves reactive endCursor and stricter caller limits', async () => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let i = 0; i < 10; i++) await ctx.db.insert('listings', listing(`reactive-${i}`, 1000 + i, i));
    });
    const first = await t.query(api.listings.listActivePaged, { sort: 'priceLow', paginationOpts: { cursor: null, numItems: 4 } });
    const replay = await t.query(api.listings.listActivePaged, { sort: 'priceLow', paginationOpts: { cursor: null, endCursor: first.continueCursor, numItems: 1, id: 7 } });
    expect(replay.page.map(v => v.id)).toEqual(first.page.map(v => v.id));
    const small = await t.query(api.listings.listActivePaged, { sort: 'priceLow', paginationOpts: { cursor: null, numItems: 20, maximumRowsRead: 2 } });
    expect(small.page).toHaveLength(2);
    expect(small.isDone).toBe(false);
  });
});


describe('merged indexed filters', () => {
  it.each(['newest', 'priceLow', 'priceHigh'] as const)('finds sparse %s matches immediately through disjoint index branches', async sort => {
    const t = convexTest(schema, modules);
    await t.run(async ctx => {
      for (let i = 0; i < 600; i++) await ctx.db.insert('listings', listing(`noise-${i}`, 1000 + i, 1000 + i, { brand: 'Noise' }));
      for (let i = 0; i < 6; i++) await ctx.db.insert('listings', listing(`match-${i}`, sort === 'priceLow' ? 5000 + i : 100 + i, 100 + i, { brand: i % 2 ? 'A' : 'B', model: i % 3 ? 'M' : 'N' }));
    });
    const args = { mergeFilters: true, sort, brands: ['B', 'A', 'B'], models: ['M', 'N'], paginationOpts: { cursor: null, numItems: 2 } };
    const first = await t.query(api.listings.listActivePaged, args);
    expect(first.page).toHaveLength(2);
    const expected = Array.from({ length: 6 }, (_, i) => `match-${sort === 'priceLow' ? i : 5 - i}`);
    const ids = first.page.map(v => v.id);
    let cursor = first.continueCursor;
    for (let i = 0; i < 5; i++) {
      const next = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { cursor, numItems: 2 } });
      ids.push(...next.page.map(v => v.id));
      if (next.isDone) break;
      cursor = next.continueCursor;
    }
    expect(ids).toEqual(expected);
    expect(new Set(ids).size).toBe(6);
    // A pinned prior page expands when a new matching row is inserted into it.
    await t.run(ctx => ctx.db.insert('listings', listing('inserted', sort === 'priceLow' ? 99 : 999, 999, { brand: 'A', model: 'M' })));
    const pinned = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { cursor: null, endCursor: first.continueCursor, numItems: 2 } });
    expect(pinned.page.map(v => v.id)).toEqual(['inserted', ...first.page.map(v => v.id)]);
    const following = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { cursor: first.continueCursor, numItems: 2 } });
    expect(following.page.map(v => v.id)).toEqual(expected.slice(2, 4));
    await t.run(async ctx => {
      const row = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', first.page[0].id)).unique();
      await ctx.db.delete(row!._id);
    });
    const afterDelete = await t.query(api.listings.listActivePaged, { ...args, paginationOpts: { cursor: null, endCursor: first.continueCursor, numItems: 2 } });
    expect(afterDelete.page.map(v => v.id)).toEqual(['inserted', first.page[1].id]);

  });
  it('does not discard selections beyond the branch budget', async () => {
    const t = convexTest(schema, modules);
    await t.run(ctx => ctx.db.insert('listings', listing('last-choice', 100, 100, { brand: 'Brand20' })));
    const result = await t.query(api.listings.listActivePaged, { mergeFilters: true, brands: Array.from({ length: 21 }, (_, i) => `Brand${i}`), paginationOpts: { cursor: null, numItems: 20 } });
    expect(result.page.map(v => v.id)).toEqual(['last-choice']);
  });
});

it('merged price ties have stable, duplicate-free cursor boundaries', async () => {
 const t = convexTest(schema, modules);
 await t.run(async ctx => { for (let i = 0; i < 9; i++) await ctx.db.insert('listings', listing(`tie-${i}`, 100, 100, { brand: i % 2 ? 'A' : 'B' })); });
 const seen: string[] = [];
 let cursor: string | null = null;
 for (let i = 0; i < 10; i++) {
   const page: { page: Array<{ id: string }>; isDone: boolean; continueCursor: string } = await t.query(api.listings.listActivePaged, { mergeFilters: true, sort: 'priceLow', brands: ['A', 'B'], paginationOpts: { numItems: 2, cursor } });
   seen.push(...page.page.map(v => v.id));
   if (page.isDone) break;
   cursor = page.continueCursor;
 }
 expect(seen).toHaveLength(9); expect(new Set(seen).size).toBe(9);
});
