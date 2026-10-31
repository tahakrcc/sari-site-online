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

async function acceptConsignment(fixture: Awaited<ReturnType<typeof setup>>) {
  const dealId = await requestConsignment(fixture);
  await fixture.gallery.client.mutation(api.galleryDeals.respond, { dealId, action: 'accept' });
  const listing = await fixture.t.run(ctx => ctx.db.query('listings')
    .withIndex('by_vehicle_status', q => q.eq('vehicleGameId', fixture.vehicleGameId).eq('status', 'active'))
    .unique());
  if (!listing) throw new Error('Konsinye ilan oluşturulmadı.');
  return { dealId, listing };
}

describe('konsinye satış fiyatı için açık sahip onayı', () => {
  it('galerinin doğrudan/toplu fiyat değişimini ve 1 ₺ teklif kabulünü engeller', async () => {
    const fixture = await setup(100_000, 'floor');
    const buyer = await createPlayer(fixture.t, 'FloorBuyer', 2_000_000);
    const { listing } = await acceptConsignment(fixture);
    expect(listing.consignmentMinimumSalePrice).toBe(1_000_000);

    await expect(fixture.gallery.client.mutation(api.listings.updatePrice, {
      gameId: listing.gameId, newPrice: 1,
    })).rejects.toThrow('açık onayı');
    await expect(fixture.gallery.client.mutation(api.galleryDashboard.bulkManageListings, {
      listingGameIds: [listing.gameId], priceChangePercent: -20,
    })).rejects.toThrow('açık onayı');

    await expect(buyer.client.mutation(api.offers.submit, { listingGameId: listing.gameId, amount: 1 }))
      .rejects.toThrow('en az %80');
    // Eski sürümde oluşturulmuş aşırı düşük teklif, yeni giriş sınırına rağmen
    // satışın merkezi fiyat onayını hâlâ geçememeli.
    const offerId = await fixture.t.run(ctx => ctx.db.insert('offers', {
      listingGameId: listing.gameId, vehicleGameId: fixture.vehicleGameId,
      buyerId: buyer.playerId, buyerName: 'FloorBuyer',
      sellerType: 'player', sellerId: fixture.gallery.playerId,
      sellerName: 'Galeri-floor Galeri', askingPrice: listing.price,
      amount: 1, status: 'pending', events: [],
      expiresAt: Date.now() + 86_400_000, createdAt: Date.now(), updatedAt: Date.now(),
    }));
    await expect(fixture.gallery.client.mutation(api.offers.respond, { offerId, action: 'accept' }))
      .rejects.toThrow('1.000.000 ₺ altına inemez');
    await fixture.t.run(async ctx => {
      expect((await ctx.db.get(offerId))?.status).toBe('pending');
      expect((await ctx.db.get(fixture.seller.playerId))?.balance).toBe(100_000);
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique();
      expect(vehicle?.ownerId).toBe(fixture.seller.playerId);
    });

    // Eski sürümden kalan, ödeme bekleme durumundaki teklif de merkezi satış
    // kontrolünü atlayamaz.
    await fixture.t.run(ctx => ctx.db.patch(offerId, { paymentState: 'buyer_ready', paymentAmount: 1 }));
    await expect(fixture.gallery.client.mutation(api.offers.completeAfterFunds, { offerId }))
      .rejects.toThrow('1.000.000 ₺ altına inemez');
  });

  it('sahip düşük fiyatı açıkça onayladıktan sonra o tutardaki teklifi tamamlar', async () => {
    const fixture = await setup(100_000, 'approved-floor');
    const buyer = await createPlayer(fixture.t, 'ApprovedBuyer', 2_000_000);
    const { listing } = await acceptConsignment(fixture);
    const offerId = await buyer.client.mutation(api.offers.submit, { listingGameId: listing.gameId, amount: 900_000 });

    const submitted = await fixture.gallery.client.mutation(api.listingEdits.submit, {
      listingGameId: listing.gameId,
      proposed: {
        title: 'Auron A5 Prime', price: 900_000, location: listing.location,
        description: listing.description ?? '', inspectionShared: false,
      },
    });
    if (submitted.mode !== 'pending') throw new Error('Sahip onayı beklenmedi.');
    expect(await fixture.seller.client.mutation(api.listingEdits.respond, {
      requestId: submitted.requestId, decision: 'approve',
    })).toBe('approved');
    expect(await fixture.t.run(async ctx => (await ctx.db.get(listing._id))?.consignmentMinimumSalePrice)).toBe(900_000);
    // Önceden kaydedilmiş açık onaylar, yeni alanı olmayan eski ilanlarda da geçerlidir.
    await fixture.t.run(ctx => ctx.db.patch(listing._id, { consignmentMinimumSalePrice: undefined }));

    await expect(fixture.gallery.client.mutation(api.offers.respond, { offerId, action: 'accept' }))
      .resolves.toMatchObject({ outcome: 'completed', price: 900_000 });
    await fixture.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique();
      expect(vehicle?.ownerId).toBe(buyer.playerId);
      expect((await ctx.db.get(fixture.seller.playerId))?.balance).toBeGreaterThan(100_000);
    });
  });

  it('eski ilanda kabul anlaşmasından tabanı bulur; kanıt yoksa satışı kapatır', async () => {
    const fixture = await setup(100_000, 'legacy-floor');
    const buyer = await createPlayer(fixture.t, 'LegacyBuyer', 2_000_000);
    const { listing } = await acceptConsignment(fixture);
    await fixture.t.run(ctx => ctx.db.patch(listing._id, { consignmentMinimumSalePrice: undefined, price: 1 }));

    await expect(buyer.client.mutation(api.purchases.purchaseListing, { listingGameId: listing.gameId }))
      .rejects.toThrow('1.000.000 ₺ altına inemez');
    await fixture.t.run(ctx => ctx.db.patch(listing._id, { price: 1_000_000 }));
    await expect(buyer.client.mutation(api.purchases.purchaseListing, { listingGameId: listing.gameId }))
      .resolves.toMatchObject({ price: 1_000_000 });

    const another = await setup(100_000, 'missing-proof');
    const anotherBuyer = await createPlayer(another.t, 'UnverifiedBuyer', 2_000_000);
    const { dealId: missingDealId, listing: unverified } = await acceptConsignment(another);
    await another.t.run(async ctx => {
      await ctx.db.patch(unverified._id, { consignmentMinimumSalePrice: undefined });
      await ctx.db.delete(missingDealId);
    });
    await expect(anotherBuyer.client.mutation(api.purchases.purchaseListing, { listingGameId: unverified.gameId }))
      .rejects.toThrow('sahipçe onaylanan fiyatı doğrulanamadı');
  });
});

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

  it('sıfır kilometre talebinde kullanılmış aracı hem seçimde hem teklifte reddeder', async () => {
    const fixture = await setup(100_000, 'zero-mileage');
    const requestId = await fixture.gallery.client.mutation(api.buyRequests.create, { maxMileage: 0, maxPrice: 1_100_000 });
    const queryArgs = { paginationOpts: { numItems: 20, cursor: null }, buyRequestId: requestId };
    expect((await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, queryArgs)).page).toEqual([]);
    const args = { vehicleGameId: fixture.vehicleGameId, galleryOwnerId: fixture.gallery.playerId, mode: 'outright' as const, price: 1_000_000, buyRequestId: requestId };
    await expect(fixture.seller.client.mutation(api.galleryDeals.requestToGallery, args)).rejects.toThrow('kriterlerine');
    await fixture.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique();
      await ctx.db.patch(vehicle!._id, { mileage: 0 });
    });
    expect((await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, queryArgs)).page).toHaveLength(1);
    await fixture.seller.client.mutation(api.galleryDeals.requestToGallery, args);
  });

  it('kendi alım talebinde araç seçimini ve doğrudan teklif göndermeyi engeller', async () => {
    const fixture = await setup(100_000, 'own-request');
    const requestId = await fixture.gallery.client.mutation(api.buyRequests.create, { maxPrice: 1_100_000 });
    await fixture.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique();
      await ctx.db.patch(vehicle!._id, { ownerId: fixture.gallery.playerId });
    });
    expect((await fixture.gallery.client.query(api.vehicles.mineGallerySaleCandidatesPaged, { paginationOpts: { numItems: 20, cursor: null }, buyRequestId: requestId })).page).toEqual([]);
    await expect(fixture.gallery.client.mutation(api.galleryDeals.requestToGallery, { vehicleGameId: fixture.vehicleGameId, galleryOwnerId: fixture.gallery.playerId, mode: 'outright', price: 1_000_000, buyRequestId: requestId })).rejects.toThrow('Kendi galerinize');
  });

  it('cron çalışmadan süresi dolmuş talebin araçlarını ve teklifini engeller', async () => {
    const fixture = await setup(100_000, 'expired-request');
    const requestId = await fixture.gallery.client.mutation(api.buyRequests.create, { maxPrice: 1_100_000 });
    await fixture.t.run(ctx => ctx.db.patch(requestId, { createdAt: Date.now() - 8 * 86400000, expiresAt: Date.now() - 1000 }));
    expect((await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, { paginationOpts: { numItems: 20, cursor: null }, buyRequestId: requestId })).page).toEqual([]);
    await expect(fixture.seller.client.mutation(api.galleryDeals.requestToGallery, { vehicleGameId: fixture.vehicleGameId, galleryOwnerId: fixture.gallery.playerId, mode: 'outright', price: 1_000_000, buyRequestId: requestId })).rejects.toThrow('aktif değil');
    await fixture.t.mutation(internal.buyRequests.expireOne, { requestId });
    expect(await fixture.seller.client.query(api.buyRequests.getActive, { requestId })).toBeNull();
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

  it('galeri alım talebinde eski marka/model yazım farkları aracı gizlemez', async () => {
    const fixture = await setup(100_000, 'normalized-request');
    await fixture.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique();
      if (!vehicle) throw new Error('Test aracı bulunamadı.');
      await ctx.db.patch(vehicle._id, { brand: ' AurON ', model: ' a5 ' });
    });
    const requestId = await fixture.gallery.client.mutation(api.buyRequests.create, {
      brand: 'auron', model: 'A5', maxPrice: 1_100_000,
    });
    const page = await fixture.seller.client.query(api.vehicles.mineGallerySaleCandidatesPaged, {
      paginationOpts: { numItems: 20, cursor: null }, buyRequestId: requestId,
    });
    expect(page.page.map(vehicle => vehicle.id)).toContain(fixture.vehicleGameId);
    await expect(fixture.seller.client.mutation(api.galleryDeals.requestToGallery, {
      vehicleGameId: fixture.vehicleGameId, galleryOwnerId: fixture.gallery.playerId,
      mode: 'outright', price: 1_000_000, buyRequestId: requestId,
    })).resolves.toBeTruthy();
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

  it('bakiye yetersizse eksik komisyonla iptale izin vermez', async () => {
    const fixture = await setup(79_999, 'insufficient');
    const dealId = await requestConsignment(fixture);

    await expect(fixture.seller.client.mutation(api.galleryDeals.respond, { dealId, action: 'cancel' }))
      .rejects.toThrow('komisyonun tamamı');

    const result = await fixture.t.run(async (ctx) => ({
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      deal: await ctx.db.get(dealId),
    }));
    expect(result.seller?.balance).toBe(79_999);
    expect(result.gallery?.balance).toBe(1_000_000);
    expect(result.deal).toMatchObject({ status: 'pending' });
    expect(result.deal?.cancellationFeePaidAt).toBeUndefined();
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

  it('konsinye talebi 24 saat sonra ücretsiz sona erer, araç serbest kalır ve yeniden gönderim galeriye bildirilir', async () => {
    const fixture = await setup(100_000, 'consignment-expiry');
    const outsider = await createPlayer(fixture.t, 'ExpiryOutsider', 100_000);
    const dealId = await requestConsignment(fixture);
    const original = await fixture.t.run(ctx => ctx.db.get(dealId));
    expect(original?.expiresAt).toBeGreaterThan(original?.createdAt ?? 0);
    await expect(outsider.client.mutation(api.galleryDeals.resendExpiredConsignment, { dealId }))
      .rejects.toThrow('Yeniden gönderilebilecek');
    await expect(fixture.seller.client.mutation(api.galleryDeals.resendExpiredConsignment, { dealId }))
      .rejects.toThrow('henüz dolmadı');

    await fixture.t.run(ctx => ctx.db.patch(dealId, { expiresAt: Date.now() - 1 }));
    await fixture.t.mutation(internal.galleryDeals.expireInvite, { dealId });
    await fixture.t.mutation(internal.galleryDeals.expireInvite, { dealId });
    const beforeResend = await fixture.t.run(async ctx => ({
      deal: await ctx.db.get(dealId),
      seller: await ctx.db.get(fixture.seller.playerId),
      gallery: await ctx.db.get(fixture.gallery.playerId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique(),
    }));
    expect(beforeResend.deal?.status).toBe('expired');
    expect(beforeResend.deal?.events.filter(e => e.type === 'expired')).toHaveLength(1);
    expect(beforeResend.seller?.balance).toBe(100_000);
    expect(beforeResend.gallery?.balance).toBe(1_000_000);
    expect(beforeResend.vehicle?.availability?.activeGalleryDealId).toBeUndefined();
    await expect(fixture.gallery.client.mutation(api.galleryDeals.respond, { dealId, action: 'accept' }))
      .rejects.toThrow('artık işlem kabul etmiyor');

    const newId = await fixture.seller.client.mutation(api.galleryDeals.resendExpiredConsignment, { dealId });
    await expect(fixture.seller.client.mutation(api.galleryDeals.resendExpiredConsignment, { dealId }))
      .rejects.toThrow('devam eden bir galeri anlaşması');
    const afterResend = await fixture.t.run(async ctx => ({
      deal: await ctx.db.get(newId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique(),
      notifications: await ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', fixture.gallery.playerId)).take(10),
    }));
    expect(afterResend.deal).toMatchObject({ status: 'pending', initiatedBy: 'seller', mode: 'consignment', price: 1_000_000 });
    expect(afterResend.deal?.expiresAt).toBeGreaterThan(afterResend.deal?.createdAt ?? 0);
    expect(afterResend.vehicle?.availability?.activeGalleryDealId).toBe(newId);
    expect(afterResend.notifications.some(n => n.targetPath === `/gallery/deal/${newId}`)).toBe(true);
  });

  it('eski konsinye kayıtlarını partiler halinde sürelendirir ve geçmiş olanları ücretsiz kapatır', async () => {
    const fixture = await setup(100_000, 'legacy-expiry');
    const dealId = await requestConsignment(fixture);
    await fixture.t.run(ctx => ctx.db.patch(dealId, {
      createdAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
      expiresAt: undefined,
    }));

    await fixture.t.mutation(internal.galleryDeals.ensureLegacyExpiryBackfill, {});
    const result = await fixture.t.mutation(internal.galleryDeals.processLegacyExpiryBackfill, {});
    expect(result).toMatchObject({ completed: true });
    await fixture.t.mutation(internal.galleryDeals.processLegacyExpiryBackfill, {});
    const state = await fixture.t.run(async ctx => ({
      deal: await ctx.db.get(dealId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', fixture.vehicleGameId)).unique(),
      seller: await ctx.db.get(fixture.seller.playerId),
    }));
    expect(state.deal?.status).toBe('expired');
    expect(state.deal?.events.filter(e => e.type === 'expired')).toHaveLength(1);
    expect(state.vehicle?.availability?.activeGalleryDealId).toBeUndefined();
    expect(state.seller?.balance).toBe(100_000);
    const newId = await fixture.seller.client.mutation(api.galleryDeals.resendExpiredConsignment, { dealId });
    expect(newId).not.toBe(dealId);
  });

  it('eski ama henüz 24 saati dolmamış konsinye teklifine bitiş tarihi atar', async () => {
    const fixture = await setup(100_000, 'legacy-future');
    const dealId = await requestConsignment(fixture);
    const createdAt = Date.now() - 60 * 60 * 1000;
    await fixture.t.run(ctx => ctx.db.patch(dealId, { createdAt, expiresAt: undefined }));
    await fixture.t.mutation(internal.galleryDeals.ensureLegacyExpiryBackfill, {});
    await fixture.t.mutation(internal.galleryDeals.processLegacyExpiryBackfill, {});
    const deal = await fixture.t.run(ctx => ctx.db.get(dealId));
    expect(deal?.status).toBe('pending');
    expect(deal?.expiresAt).toBe(createdAt + 24 * 60 * 60 * 1000);
  });

  it('süre sınırında kabul yerine açık expired sonucu döndürür', async () => {
    const fixture = await setup(100_000, 'expiry-action');
    const dealId = await requestConsignment(fixture);
    await fixture.t.run(ctx => ctx.db.patch(dealId, { expiresAt: Date.now() - 1 }));
    await expect(fixture.gallery.client.mutation(api.galleryDeals.respond, { dealId, action: 'accept' }))
      .resolves.toBe('expired');
    const deal = await fixture.t.run(ctx => ctx.db.get(dealId));
    expect(deal?.status).toBe('expired');
    expect(deal?.events.filter(e => e.type === 'accepted')).toHaveLength(0);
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
      notification: await ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', fixture.seller.playerId)).first(),
    }));
    expect(result.seller?.balance).toBe(100_000);
    expect(result.gallery?.balance).toBe(1_000_000);
    expect(result.deal).toMatchObject({ status: 'rejected' });
    expect(result.deal?.cancellationFeePaidAt).toBeUndefined();
    expect(result.notification?.targetPath).toBe(`/gallery/deal/${dealId}`);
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
