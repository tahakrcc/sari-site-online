import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { Id } from './_generated/dataModel';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { galleryTier } from './lib/gallery';

type PlayerOverrides = Partial<{
  level: number;
  role: 'player' | 'admin' | 'owner';
  gallery: { name: string; plateText?: string };
}>;

async function createPlayer(
  t: ReturnType<typeof convexTest>,
  suffix: string,
  overrides: PlayerOverrides = {},
) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${suffix}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: overrides.role ?? 'player',
    displayName: suffix,
    username: suffix.toLocaleLowerCase('en-US'),
    avatarInitials: suffix.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance: 50_000_000,
    xp: 0,
    level: overrides.level ?? 1,
    levelTitle: 'Yeni Sürücü',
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
    profileFrame: 'default',
    unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
    ...(overrides.gallery ? {
      gallery: {
        id: `gallery-${suffix}`,
        name: overrides.gallery.name,
        slug: suffix,
        description: '',
        foundedAt: Date.now(),
        theme: 'classic',
        plateText: overrides.gallery.plateText ?? 'SS 01',
        logoText: 'SS',
        ownedCustomizationIds: [],
        equippedCustomizationIds: [],
      },
    } : {}),
  }));
  return { userId, playerId, client: t.withIdentity({ subject: userId }) };
}

async function insertListing(
  t: ReturnType<typeof convexTest>,
  sellerId: Id<'players'>,
  gameId: string,
  fields: Record<string, unknown> = {},
) {
  return await t.run((ctx) => ctx.db.insert('listings', {
    gameId,
    vehicleGameId: `vehicle-${gameId}`,
    brand: 'Auron',
    model: 'A5',
    trim: 'Prime',
    year: 2024,
    mileage: 10_000,
    price: 2_000_000,
    location: 'İstanbul',
    sellerType: 'player' as const,
    sellerId,
    sellerName: 'Satıcı',
    sellerRating: 5,
    status: 'active' as const,
    fuel: 'Benzin',
    transmission: 'Otomatik',
    color: 'blue',
    postedAtLabel: 'Şimdi',
    publishedAt: Date.now(),
    ...fields,
  }));
}

describe('galeri bilgisinin ilana denormalizasyonu', () => {
  it('galeri ve kişisel ilan haklarını seçilen yayın biçimine göre ayrı sayar', async () => {
    const t = convexTest(schema, modules);
    const seller = await createPlayer(t, 'HakTesti', { level: 20, gallery: { name: 'Hak Galeri' } });
    await insertListing(t, seller.playerId, 'gallery-right-1', { listedByGalleryId: seller.playerId, galleryName: 'Hak Galeri' });
    await insertListing(t, seller.playerId, 'gallery-right-2', { galleryName: 'Hak Galeri' });
    await insertListing(t, seller.playerId, 'personal-right-1', { hideGallery: true });

    const galleryPreview = await seller.client.query(api.listings.feePreview, { price: 1_000_000, withGallery: true });
    const personalPreview = await seller.client.query(api.listings.feePreview, { price: 1_000_000, withGallery: false });

    expect(galleryPreview).toMatchObject({ isGallery: true, usesGalleryQuota: true, activeCount: 2 });
    expect(personalPreview).toMatchObject({ isGallery: true, usesGalleryQuota: false, activeCount: 1 });
  });

  it('liste sorgusu galeri bilgisini ilandan okur, satıcı belgesinden değil', async () => {
    const t = convexTest(schema, modules);
    const seller = await createPlayer(t, 'Galerici', { level: 20, gallery: { name: 'Yıldız Galeri', plateText: '34 YG' } });
    await insertListing(t, seller.playerId, 'listing-denorm', {
      galleryName: 'Yıldız Galeri',
      galleryPlateText: '34 YG',
      galleryTier: 2,
    });

    const listings = await t.query(api.listings.listActive, {});
    expect(listings).toHaveLength(1);
    expect(listings[0].galleryName).toBe('Yıldız Galeri');
    expect(listings[0].seller).toBe('Yıldız Galeri');
    expect(listings[0].galleryPlateText).toBe('34 YG');
    expect(listings[0].galleryTier).toBe(2);

    // Satıcı belgesindeki galeri adı değişse bile ilan kendi kopyasını gösterir:
    // bu, liste sorgusunun oyuncu belgesini artık okumadığının kanıtıdır.
    await t.run((ctx) => ctx.db.patch(seller.playerId, {
      gallery: {
        id: 'gallery-Galerici',
        name: 'Değişmiş Galeri',
        slug: 'galerici',
        description: '',
        foundedAt: Date.now(),
        theme: 'classic',
        plateText: '06 XX',
        logoText: 'SS',
        ownedCustomizationIds: [],
        equippedCustomizationIds: [],
      },
    }));
    const after = await t.query(api.listings.listActive, {});
    expect(after[0].galleryName).toBe('Yıldız Galeri');
  });

  it('galerisiz yayınlanan ilan galeri markası taşımaz', async () => {
    const t = convexTest(schema, modules);
    const seller = await createPlayer(t, 'Gizli', { level: 20, gallery: { name: 'Gizli Galeri' } });
    await insertListing(t, seller.playerId, 'listing-hidden', {
      hideGallery: true,
      galleryName: 'Gizli Galeri',
      galleryTier: 2,
    });
    const listings = await t.query(api.listings.listActive, {});
    expect(listings[0].galleryName).toBeUndefined();
    expect(listings[0].galleryTier).toBeUndefined();
  });

  it('galeri adı güncellenince aktif ilanlar tazelenir', async () => {
    const t = convexTest(schema, modules);
    const seller = await createPlayer(t, 'Guncel', { level: 20, gallery: { name: 'İlk Ad', plateText: '34 AA' } });
    await insertListing(t, seller.playerId, 'listing-sync', { galleryName: 'İlk Ad', galleryPlateText: '34 AA', galleryTier: 2 });

    await seller.client.mutation(api.players.updateGallery, {
      name: 'Yeni Ad',
      description: 'açıklama',
      theme: 'classic',
      plateText: '34 BB',
    });

    const listings = await t.query(api.listings.listActive, {});
    expect(listings[0].galleryName).toBe('Yeni Ad');
    expect(listings[0].galleryPlateText).toBe('34 BB');
  });

  it('seviye atlayıp tier değiştiğinde aktif ilanların tier alanı tazelenir', async () => {
    const t = convexTest(schema, modules);
    // Seviye 14 → tier 1. Yeterli XP verildiğinde Sv15'i geçer ve tier 2 olur.
    const seller = await createPlayer(t, 'Yukselen', { level: 14, gallery: { name: 'Yükselen Galeri' } });
    await insertListing(t, seller.playerId, 'listing-tier', { galleryName: 'Yükselen Galeri', galleryTier: 1 });

    const admin = await createPlayer(t, 'Owner', { role: 'owner' });
    await t.run(async (ctx) => {
      const player = (await ctx.db.get(seller.playerId))!;
      const { applyXpAndPatch } = await import('./lib/playerXp');
      await applyXpAndPatch(ctx as never, player, [{ reason: 'achievement', label: 'test', amount: 1_000_000 }]);
    });

    const updated = await t.run(async (ctx) => {
      const rows = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'listing-tier')).unique();
      return rows;
    });
    const player = await t.run((ctx) => ctx.db.get(seller.playerId));
    expect(player!.level).toBeGreaterThanOrEqual(15);
    expect(updated!.galleryTier).toBe(galleryTier(player!.level));
    expect(updated!.galleryTier).toBeGreaterThan(1);
    expect(admin.playerId).toBeDefined();
  });

  it('backfill işi eski ilanlara galeri alanlarını işler', async () => {
    const t = convexTest(schema, modules);
    const seller = await createPlayer(t, 'Eski', { level: 30, gallery: { name: 'Eski Galeri', plateText: '35 ZZ' } });
    await insertListing(t, seller.playerId, 'listing-legacy');

    const result = await t.mutation(internal.migrations.backfillListingGalleryFields.run, {});
    expect(result.updated).toBe(1);
    expect(result.isDone).toBe(true);

    const row = await t.run((ctx) => ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'listing-legacy')).unique());
    expect(row!.galleryName).toBe('Eski Galeri');
    expect(row!.galleryPlateText).toBe('35 ZZ');
    expect(row!.galleryTier).toBe(3);

    // İkinci çalıştırma idempotenttir.
    const again = await t.mutation(internal.migrations.backfillListingGalleryFields.run, {});
    expect(again.updated).toBe(0);
  });
});
