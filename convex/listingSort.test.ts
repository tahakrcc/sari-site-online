/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('ilan havuzu sıralaması', () => {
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
  }> = {},
) {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: 'Test',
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
