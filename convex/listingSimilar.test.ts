/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

function listing(gameId: string, sellerType: 'player' | 'system', price: number, status: 'active' | 'closed' = 'active') {
  return {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: 'BMV', model: '320i', trim: 'Standart', year: 2024, mileage: 20_000,
    price, location: 'İstanbul', sellerType,
    sellerId: sellerType === 'system' ? 'system-market' : `player-${gameId}`,
    sellerName: sellerType === 'system' ? 'Sistem Pazarı' : 'Oyuncu', sellerRating: 5,
    status, fuel: 'Benzin', transmission: 'Otomatik', color: 'Siyah',
    category: 'automobile', categoryLabel: 'Otomobil', postedAtLabel: 'Şimdi', publishedAt: 1_000,
  };
}

describe('ilan detayı benzer ilanlar', () => {
  it('ilgili ilanda en çok 5 oyuncu ve 2 sistem ilanı gösterir, kendisini ve kapanan ilanları dışlar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('source', 'player', 1_000_000));
      for (let i = 0; i < 10; i += 1) await ctx.db.insert('listings', listing(`p-${i}`, 'player', 850_000 + i * 30_000));
      for (let i = 0; i < 5; i += 1) await ctx.db.insert('listings', listing(`s-${i}`, 'system', 900_000 + i * 50_000));
      await ctx.db.insert('listings', listing('closed', 'player', 1_000_000, 'closed'));
    });
    const first = await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 });
    const second = await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 });
    expect(first).toHaveLength(7);
    expect(first.filter((row) => row.sellerType === 'player')).toHaveLength(5);
    expect(first.filter((row) => row.sellerType === 'system')).toHaveLength(2);
    expect(first.map((row) => row.id)).not.toContain('source');
    expect(first.map((row) => row.id)).not.toContain('closed');
    expect(first.map((row) => row.id)).toEqual(second.map((row) => row.id));
    const otherDetail = await t.query(api.listingSimilar.forListing, { gameId: 'p-0', rotation: 1 });
    expect(otherDetail.map((row) => row.id)).not.toEqual(first.map((row) => row.id));
  });

  it('yeterli ilan yoksa yalnız mevcut uygun ilanları döndürür', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('source', 'player', 1_000_000));
      await ctx.db.insert('listings', listing('only-player', 'player', 900_000));
      await ctx.db.insert('listings', listing('only-system', 'system', 1_100_000));
    });
    const rows = await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 });
    expect(rows.map((row) => row.id).sort()).toEqual(['only-player', 'only-system'].sort());
  });

  it('aynı kategoride yeterli aday yoksa yakın fiyatlı diğer kategorilerden tamamlar', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('source', 'player', 1_000_000));
      for (let i = 0; i < 5; i += 1) {
        await ctx.db.insert('listings', { ...listing(`other-p-${i}`, 'player', 950_000 + i * 10_000), category: 'motorcycle' });
      }
      for (let i = 0; i < 2; i += 1) {
        await ctx.db.insert('listings', { ...listing(`other-s-${i}`, 'system', 1_010_000 + i * 10_000), category: 'motorcycle' });
      }
    });
    const rows = await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 });
    expect(rows).toHaveLength(7);
    expect(rows.filter((row) => row.sellerType === 'player')).toHaveLength(5);
    expect(rows.filter((row) => row.sellerType === 'system')).toHaveLength(2);
  });

  it('yakın fiyatı uzak fiyatlı aynı kategoriye tercih eder, pahalı ilanları tamamen dışlamaz', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('listings', listing('source', 'player', 1_000_000));
      for (let i = 0; i < 5; i += 1) {
        await ctx.db.insert('listings', { ...listing(`far-${i}`, 'player', 8_000_000 + i * 100_000), brand: 'Forde' });
      }
      await ctx.db.insert('listings', { ...listing('near', 'player', 1_080_000), brand: 'Pejo', category: 'motorcycle' });
      await ctx.db.insert('listings', { ...listing('higher', 'system', 1_400_000), brand: 'Fiot' });
      await ctx.db.insert('listings', { ...listing('far-system', 'system', 7_000_000), brand: 'Tesva' });
    });
    const rows = await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 });
    expect(rows[0].id).toBe('near');
    expect(rows).toHaveLength(7);
    expect(rows.map((row) => row.id)).toContain('higher');
    expect(rows.map((row) => row.id)).toContain('far-system');
  });

  it('geçersiz ilan fotoğrafı varsa detay ekranındaki katalog kapağını kullanır', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const stalePhoto = await ctx.storage.store(new Blob(['old'], { type: 'image/jpeg' }));
      const catalogPhoto = await ctx.storage.store(new Blob(['catalog'], { type: 'image/jpeg' }));
      await ctx.storage.delete(stalePhoto);
      await ctx.db.insert('vehicleCatalog', {
        brand: 'BMV', model: '320i', model3d: 'bmv-320i', category: 'automobile',
        bodyType: 'sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
        baseMarketValue: 1_000_000, photos: [catalogPhoto], createdAt: 1_000,
      });
      await ctx.db.insert('listings', listing('source', 'player', 1_000_000));
      await ctx.db.insert('listings', {
        ...listing('candidate', 'system', 950_000), model3d: 'bmv-320i',
        mediaStorageIds: [stalePhoto],
      });
    });
    const card = (await t.query(api.listingSimilar.forListing, { gameId: 'source', rotation: 1 }))[0];
    const detail = await t.query(api.listings.get, { gameId: 'candidate' });
    expect(card.photoUrl).toBeTruthy();
    expect(card.photoUrl).toBe(detail?.photoUrls[0]);
  });
});
