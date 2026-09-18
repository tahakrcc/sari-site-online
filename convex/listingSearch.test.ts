/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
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
  });
});
