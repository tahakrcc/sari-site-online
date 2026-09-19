import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

async function createPlayer(
  t: ReturnType<typeof convexTest>,
  name: string,
  balance: number,
  gallery = false,
) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${name}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('tr-TR'),
    avatarInitials: name.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance,
    xp: 0,
    level: gallery ? 15 : 5,
    levelTitle: 'Sürücü',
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
    ...(gallery ? {
      gallery: {
        id: `gallery-${name}`,
        name: `${name} Galeri`,
        slug: name.toLocaleLowerCase('tr-TR'),
        description: '',
        foundedAt: Date.now(),
        theme: 'classic',
        logoText: 'TG',
        ownedCustomizationIds: [],
        equippedCustomizationIds: [],
      },
    } : {}),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

async function setup(balance = 100_000, suffix = 'default') {
  const t = convexTest(schema, modules);
  const seller = await createPlayer(t, `Satici-${suffix}`, balance);
  const gallery = await createPlayer(t, `Galeri-${suffix}`, 1_000_000, true);
  const vehicleGameId = `gallery-deal-vehicle-${suffix}`;
  await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: vehicleGameId,
    brand: 'Auron',
    model: 'A5',
    trim: 'Prime',
    year: 2024,
    mileage: 12_000,
    color: 'blue',
    colorName: 'Mavi',
    fuel: 'Benzin',
    transmission: 'Otomatik',
    marketValue: 1_000_000,
    lastSalePrice: 900_000,
    rarity: 'standard',
    ownerType: 'player' as const,
    ownerId: seller.playerId,
    ownerName: `Satici-${suffix}`,
    ownershipHistory: [],
    createdAt: Date.now(),
  }));
  return { t, seller, gallery, vehicleGameId };
}

async function requestConsignment(fixture: Awaited<ReturnType<typeof setup>>) {
  return fixture.seller.client.mutation(api.galleryDeals.requestToGallery, {
    vehicleGameId: fixture.vehicleGameId,
    galleryOwnerId: fixture.gallery.playerId,
    mode: 'consignment',
    price: 1_000_000,
    commissionRate: 0.08,
  });
}

describe('galeri anlaşması iptal komisyonu', () => {
  it('gönderilen teklifi garaj ve ilan seçimi için araç özetiyle gösterir, iptalden sonra aracı serbest bırakır', async () => {
    const fixture = await setup(100_000, 'vehicle-summary');
    const dealId = await requestConsignment(fixture);
    const paginationOpts = { numItems: 20, cursor: null };

    const duringDeal = await fixture.seller.client.query(api.vehicles.minePaged, { paginationOpts });
    expect(duringDeal.page).toHaveLength(1);
    expect(duringDeal.page[0]).toMatchObject({
      id: fixture.vehicleGameId,
      listingEligibility: 'gallery_deal',
      activeGalleryDeal: {
        id: dealId,
        galleryName: `Galeri-vehicle-summary Galeri`,
        status: 'pending',
        mode: 'consignment',
        price: 1_000_000,
        commissionRate: 0.08,
        cancellationFee: 80_000,
      },
    });

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' });
    const afterWithdrawal = await fixture.seller.client.query(api.vehicles.minePaged, { paginationOpts });
    expect(afterWithdrawal.page[0]).toMatchObject({
      id: fixture.vehicleGameId,
      listingEligibility: 'eligible',
    });
    expect(afterWithdrawal.page[0]?.activeGalleryDeal).toBeUndefined();
  });

  it('araç seçiminde alım talebi kriterine uymayan ve başka işlemde olan aracı gizler', async () => {
    const fixture = await setup(100_000, 'candidate');
    await fixture.t.run((ctx) => ctx.db.insert('vehicles', {
      gameId: 'gallery-deal-vehicle-mismatch',
      brand: 'Başka', model: 'Model', trim: 'Standart', year: 2020, mileage: 90_000,
      color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
      marketValue: 700_000, lastSalePrice: 650_000, rarity: 'standard',
      ownerType: 'player' as const, ownerId: fixture.seller.playerId, ownerName: 'Satıcı',
      ownershipHistory: [], createdAt: Date.now(),
    }));
    const requestId = await fixture.gallery.client.mutation(api.buyRequests.create, {
      brand: 'Auron', model: 'A5', minYear: 2024, maxMileage: 20_000, maxPrice: 1_100_000,
    });
    const paginationOpts = { numItems: 20, cursor: null };

    const available = await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, {
      paginationOpts, buyRequestId: requestId,
    });
    expect(available.page.map((vehicle) => vehicle.id)).toEqual([fixture.vehicleGameId]);

    await requestConsignment(fixture);
    const afterDeal = await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, {
      paginationOpts, buyRequestId: requestId,
    });
    expect(afterDeal.page).toHaveLength(1);
    expect(afterDeal.page[0]).toMatchObject({
      id: fixture.vehicleGameId,
      listingEligibility: 'gallery_deal',
      activeGalleryDeal: { status: 'pending', cancellationFee: 80_000 },
    });

    const activeRequest = await fixture.seller.client.query(api.buyRequests.getActive, { requestId });
    expect(activeRequest).toMatchObject({ galleryOwnerId: fixture.gallery.playerId, maxPrice: 1_100_000 });
  });

  it('bildirimi doğrudan anlaşmaya bağlar ve kaydı yalnızca katılımcılara gösterir', async () => {
    const fixture = await setup(100_000, 'notification');
    const outsider = await createPlayer(fixture.t, 'Yabanci', 1_000_000);
    const dealId = await requestConsignment(fixture);

    const galleryView = await fixture.gallery.client.query(api.galleryDeals.byId, { dealId });
    const outsiderView = await outsider.client.query(api.galleryDeals.byId, { dealId });
    const notification = await fixture.t.run((ctx) =>
      ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', fixture.gallery.playerId)).first(),
    );

    expect(galleryView?.id).toBe(dealId);
    expect(outsiderView).toBeNull();
    expect(notification?.targetPath).toBe(`/gallery/deal/${dealId}`);
  });

  it('oyuncu iptalinde komisyonu galeriye yalnızca bir kez aktarır', async () => {
    const fixture = await setup(100_000, 'paid');
    const dealId = await requestConsignment(fixture);

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' });
    await expect(fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' }))
      .rejects.toThrow('artık işlem kabul etmiyor');

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(20_000);
    expect(result.gallery?.balance).toBe(1_080_000);
    expect(result.deal).toMatchObject({
      status: 'cancelled',
      cancellationFeePaid: 80_000,
    });
    expect(result.deal?.cancellationFeePaidAt).toEqual(expect.any(Number));
  });

  it('bakiye yetersizse mevcut tutarı aktarır ve anlaşmayı kilitli bırakmaz', async () => {
    const fixture = await setup(79_999, 'insufficient');
    const dealId = await requestConsignment(fixture);

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' });

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(0);
    expect(result.gallery?.balance).toBe(1_079_999);
    expect(result.deal).toMatchObject({ status: 'cancelled', cancellationFeePaid: 79_999 });
    expect(result.deal?.cancellationFeePaidAt).toEqual(expect.any(Number));
  });

  it('kabul edilmemiş karşı teklif reddedildiğinde ücret kesmez', async () => {
    const fixture = await setup(100_000, 'counter');
    const dealId = await requestConsignment(fixture);
    await fixture.gallery.client.mutation(api.galleryDeals.respond, {
      dealId,
      action: 'counter',
      counterPrice: 800_000,
      counterCommissionRate: 0.05,
    });

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'reject' });

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(100_000);
    expect(result.gallery?.balance).toBe(1_000_000);
    expect(result.deal).toMatchObject({ status: 'rejected' });
    expect(result.deal?.cancellationFeePaidAt).toBeUndefined();
  });

  it('ilk şartlardaki iptal ücretini üst sınırla sınırlar', async () => {
    const fixture = await setup(250_000, 'fee-cap');
    const dealId = await fixture.seller.client.mutation(api.galleryDeals.requestToGallery, {
      vehicleGameId: fixture.vehicleGameId,
      galleryOwnerId: fixture.gallery.playerId,
      mode: 'consignment',
      price: 2_000_000,
      commissionRate: 0.08,
    });

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' });
    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(150_000);
    expect(result.gallery?.balance).toBe(1_100_000);
    expect(result.deal).toMatchObject({ status: 'cancelled', cancellationFeePaid: 100_000 });
  });

  it('galeri daveti kabul edilmeden aracı kilitlemez ve 24 saat sonunda kapanır', async () => {
    const fixture = await setup(100_000, 'gallery-invite');
    const dealId = await fixture.gallery.client.mutation(api.galleryDeals.inviteVehicle, {
      vehicleGameId: fixture.vehicleGameId,
      price: 900_000,
    });

    const candidates = await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(candidates.page.map((vehicle) => vehicle.id)).toContain(fixture.vehicleGameId);
    const garage = await fixture.seller.client.query(api.vehicles.minePaged, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(garage.page[0]).toMatchObject({ listingEligibility: 'eligible' });
    expect(garage.page[0]?.activeGalleryDeal).toBeUndefined();

    await fixture.t.run((ctx) => ctx.db.patch(dealId, { expiresAt: Date.now() - 1 }));
    await fixture.t.mutation(internal.galleryDeals.expireInvite, { dealId });
    expect(await fixture.t.run((ctx) => ctx.db.get(dealId))).toMatchObject({ status: 'expired' });
  });

  it('taraflar birbirini engellese bile açık karşı teklif görünür ve ücretsiz reddedilebilir', async () => {
    const fixture = await setup(100_000, 'blocked-reject');
    const dealId = await requestConsignment(fixture);
    await fixture.gallery.client.mutation(api.galleryDeals.respond, {
      dealId,
      action: 'counter',
      counterPrice: 850_000,
      counterCommissionRate: 0.05,
    });
    await fixture.t.run((ctx) => ctx.db.insert('playerBlocks', {
      blockerId: fixture.gallery.playerId,
      blockedId: fixture.seller.playerId,
      createdAt: Date.now(),
    }));

    const mine = await fixture.seller.client.query(api.galleryDeals.minePaged, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(mine.page.map((deal) => deal.id)).toContain(dealId);
    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'reject' });
    expect(await fixture.t.run((ctx) => ctx.db.get(dealId))).toMatchObject({ status: 'rejected' });
  });

  it('galerinin reddinde oyuncudan ücret kesmez', async () => {
    const fixture = await setup(100_000, 'gallery-reject');
    const dealId = await requestConsignment(fixture);

    await fixture.gallery.client.mutation(api.galleryDeals.respond, { dealId, action: 'reject' });

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(100_000);
    expect(result.gallery?.balance).toBe(1_000_000);
    expect(result.deal).toMatchObject({ status: 'rejected' });
    expect(result.deal?.cancellationFeePaidAt).toBeUndefined();
  });

  it('doğrudan satış talebinin iptalinde komisyon kesmez', async () => {
    const fixture = await setup(0, 'outright');
    const dealId = await fixture.seller.client.mutation(api.galleryDeals.requestToGallery, {
      vehicleGameId: fixture.vehicleGameId,
      galleryOwnerId: fixture.gallery.playerId,
      mode: 'outright',
      price: 1_000_000,
    });

    await fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' });

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(0);
    expect(result.gallery?.balance).toBe(1_000_000);
    expect(result.deal).toMatchObject({ status: 'cancelled', cancellationFeePaid: 0 });
  });

  it('aktif ilandaki araç kapasiteden düşünce galeri doğrudan araç alabilir', async () => {
    const fixture = await setup(0, 'outright-listed-capacity');
    await fixture.t.run(async (ctx) => {
      for (let index = 0; index < 24; index += 1) {
        await ctx.db.insert('vehicles', {
          gameId: `GALLERY-CAPACITY-${index}`,
          brand: 'Auron', model: 'G1', trim: 'Prime', year: 2025, mileage: 0,
          color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 100_000, lastSalePrice: 100_000, rarity: 'standard',
          ownerType: 'player', ownerId: fixture.gallery.playerId,
          ownerName: 'Galeri-outright-listed-capacity', ownershipHistory: [],
          ownershipSummaryVersion: 1, garageCapacityVersion: 1,
          availabilityVersion: 1,
          availability: {
            activeListingGameId: index === 0 ? 'GALLERY-CAPACITY-LISTING' : undefined,
            hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false,
            updatedAt: Date.now(),
          },
          createdAt: Date.now(),
        });
      }
      await ctx.db.insert('vehicleOwnershipSummaries', {
        playerId: fixture.gallery.playerId,
        activeOwnedCount: 24,
        activeListedCount: 1,
        updatedAt: Date.now(),
      });
    });
    const dealId = await fixture.seller.client.mutation(api.galleryDeals.requestToGallery, {
      vehicleGameId: fixture.vehicleGameId,
      galleryOwnerId: fixture.gallery.playerId,
      mode: 'outright',
      price: 500_000,
    });

    await expect(fixture.gallery.client.mutation(api.galleryDeals.respond, { dealId, action: 'accept' }))
      .resolves.toBeNull();
    const result = await fixture.t.run(async (ctx) => ({
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', fixture.vehicleGameId)).unique(),
      summary: await ctx.db.query('vehicleOwnershipSummaries').withIndex('by_playerId', (q) => q.eq('playerId', fixture.gallery.playerId)).unique(),
    }));
    expect(result.vehicle?.ownerId).toBe(fixture.gallery.playerId);
    expect(result.summary).toMatchObject({ activeOwnedCount: 25, activeListedCount: 1 });
  });
});
