/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

describe('önerilen ilan akışı', () => {
  it('tek bir pahalı kategorinin ilk ekranı kaplamasını engeller ve seed ile örneklemi yeniler', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('listings', listing(`marine-${index}`, 'marine', 50_000_000 + index));
      }
      for (let index = 0; index < 3; index += 1) {
        await ctx.db.insert('listings', listing(`auto-${index}`, 'automobile', 1_000_000 + index));
      }
    });

    const first = await t.query(api.listings.listActiveRecommended, { seed: 0 });
    const second = await t.query(api.listings.listActiveRecommended, { seed: 1 });

    expect(first.filter((item) => item.category === 'marine')).toHaveLength(1);
    expect(first.filter((item) => item.category === 'automobile')).toHaveLength(1);
    expect(first.map((item) => item.id)).not.toEqual(second.map((item) => item.id));
  });

  it('ana sayfa hurdalık vitrini aktif hurdalık ilanlarını ayrı getirir', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('scrap-active', 'scrap', 320_000));
      await ctx.db.insert('listings', listing('auto-active', 'automobile', 1_000_000));
      await ctx.db.insert('listings', { ...listing('scrap-sold', 'scrap', 280_000), status: 'closed' as const });
    });

    const result = await t.query(api.listings.listActiveScrapShowcase, {});

    expect(result.map((item) => item.id)).toEqual(['scrap-active']);
    expect(result[0]?.category).toBe('scrap');
  });
});

function listing(gameId: string, category: string, price: number) {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: category === 'marine' ? 'Azimo' : 'Test',
    model: gameId,
    trim: 'Standart',
    year: 2026,
    mileage: 0,
    price,
    location: 'İstanbul',
    sellerType: 'system' as const,
    sellerId: 'system-market',
    sellerName: 'Sistem',
    sellerRating: 5,
    status: 'active' as const,
    fuel: 'Benzin',
    transmission: 'Otomatik',
    color: 'Siyah',
    category,
    categoryLabel: category,
    postedAtLabel: 'Şimdi',
    publishedAt: Date.now(),
  };
}
