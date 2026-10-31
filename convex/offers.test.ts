import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';
import { newGalleryProgression, galleryProgression } from '../shared/galleryProgression';
import { OFFER_RULES } from '../shared/offerConfig';

function playerDocument(userId: Id<'users'>, displayName: string, username: string, balance: number) {
  return {
    userId, role: 'player' as const, displayName, username, city: 'İstanbul', balance,
    xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
    successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'default', unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [], avatarInitials: displayName.slice(0, 2).toUpperCase(),
    createdAt: Date.now(),
  };
}

async function setup(buyerBalance = 800_000, suffix = 'main') {
  const t = convexTest(schema, modules);
  const data = await t.run(async (ctx) => {
    const buyerUserId = await ctx.db.insert('users', {});
    const sellerUserId = await ctx.db.insert('users', {});
    const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Alıcı', `alici-${suffix}`, buyerBalance));
    const sellerId = await ctx.db.insert('players', playerDocument(sellerUserId, 'Satıcı', `satici-${suffix}`, 100_000));
    const vehicleGameId = `offer-vehicle-${suffix}`;
    const listingGameId = `offer-listing-${suffix}`;
    const vehicleId = await ctx.db.insert('vehicles', {
      gameId: vehicleGameId, brand: 'Test', model: 'Offer', trim: 'Standart', year: 2025,
      mileage: 10_000, color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
      marketValue: 900_000, lastSalePrice: 700_000, rarity: 'standard', ownerType: 'player',
      ownerId: sellerId, ownerName: 'Satıcı',
      ownershipHistory: [{ id: `own-${suffix}`, ownerType: 'player' as const, ownerId: sellerId, ownerName: 'Satıcı', acquiredAt: Date.now() - 10_000, acquiredPrice: 700_000 }],
      createdAt: Date.now() - 10_000,
    });
    await ctx.db.insert('listings', {
      gameId: listingGameId, vehicleGameId, title: 'Test teklif ilanı', brand: 'Test', model: 'Offer', trim: 'Standart',
      year: 2025, mileage: 10_000, price: 875_000, location: 'İstanbul', sellerType: 'player' as const,
      sellerId, sellerName: 'Satıcı', sellerRating: 5, status: 'active' as const,
      fuel: 'Benzin', transmission: 'Otomatik', color: 'white', rarity: 'standard',
      postedAtLabel: 'Şimdi', publishedAt: Date.now(),
    });
    return { buyerUserId, sellerUserId, buyerId, sellerId, vehicleId, vehicleGameId, listingGameId };
  });
  return {
    t,
    buyer: t.withIdentity({ subject: data.buyerUserId }),
    seller: t.withIdentity({ subject: data.sellerUserId }),
    ...data,
  };
}

describe('blokesiz teklif ve bakiye hazır bildirimi', () => {
  test('ilan fiyatının %80 altındaki teklifi reddeder, sınırdaki teklifi kabul eder', async () => {
    const fixture = await setup(800_000, 'minimum-offer');
    await expect(fixture.buyer.mutation(api.offers.submit, {
      listingGameId: fixture.listingGameId, amount: 699_999,
    })).rejects.toThrow('en az %80');
    const offerId = await fixture.buyer.mutation(api.offers.submit, {
      listingGameId: fixture.listingGameId, amount: 700_000,
    });
    expect((await fixture.t.run(ctx => ctx.db.get(offerId)))?.amount).toBe(700_000);
  });
  test('yeni teklif ticari kimliği kaydeder, sonraki ad değişikliği eski olayı değiştirmez', async () => {
    const fixture = await setup(800_000, 'gallery-identity');
    const gallery = { id: 'buyer-gallery', name: 'Alıcı Garaj', slug: 'alici-garaj', description: '', foundedAt: Date.now(), theme: 'classic' };
    await fixture.t.run(ctx => ctx.db.patch(fixture.buyerId, { gallery }));
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    expect(await fixture.t.run(ctx => ctx.db.get(offerId))).toMatchObject({ buyerName: 'Alıcı Garaj', events: [{ actorName: 'Alıcı Garaj' }] });
    await fixture.t.run(ctx => ctx.db.patch(fixture.buyerId, { gallery: { ...gallery, name: 'Yeni Garaj Adı' } }));
    expect((await fixture.t.run(ctx => ctx.db.get(offerId)))!.events[0].actorName).toBe('Alıcı Garaj');
  });

  test('alıcı satıcının karşı teklifini kabul edince satış tamamlanır', async () => {
    const fixture = await setup(800_000, 'counter-accepted');
    await fixture.t.run(ctx => ctx.db.patch(fixture.sellerId, { level: 25, reputationRating: 5, successfulSaleCount: 4, gallery: { id: 'g-seller', name: 'Satıcı Garaj', slug: 'seller-garaj', description: '', theme: 'classic', foundedAt: 1, ...newGalleryProgression(0) } }));
    const offerId = await fixture.buyer.mutation(api.offers.submit, {
      listingGameId: fixture.listingGameId, amount: 700_000,
    });
    await fixture.seller.mutation(api.offers.respond, {
      offerId, action: 'counter', counterAmount: 750_000,
    });

    const result = await fixture.buyer.mutation(api.offers.respond, {
      offerId, action: 'accept_counter',
    });
    expect(result).toEqual({ outcome: 'completed', price: 750_000 });
    const state = await fixture.t.run(async (ctx) => ({
      offer: await ctx.db.get(offerId),
      seller: await ctx.db.get(fixture.sellerId),
      buyer: await ctx.db.get(fixture.buyerId),
      vehicle: await ctx.db.get(fixture.vehicleId),
      listing: await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', fixture.listingGameId)).unique(),
      transactions: await ctx.db.query('transactions').withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', fixture.listingGameId)).take(5),
    }));
    expect(state.offer?.status).toBe('accepted');
    expect(galleryProgression(state.seller!)).toMatchObject({ tier: 2, earnedSales: 5 });
    expect(state.vehicle?.ownerId).toBe(fixture.buyerId);
    expect(state.listing?.status).toBe('closed');
    expect(state.transactions).toHaveLength(1);
    expect(state.transactions[0]?.price).toBe(750_000);
    expect(state.buyer?.balance).toBeLessThan(800_000);
    // A later login must receive the same purchase receipt after counter-offer settlement.
    const nextBuyerSession = fixture.t.withIdentity({ subject: fixture.buyerUserId });
    expect((await nextBuyerSession.query(api.saleCelebrations.pendingTransactions, {})).items)
      .toMatchObject([{ kind: 'purchase', proceeds: -750_000, transactionId: state.transactions[0]._id }]);
    expect((await fixture.seller.query(api.saleCelebrations.pendingTransactions, {})).items)
      .toMatchObject([{ kind: 'sale', transactionId: state.transactions[0]._id }]);
  });

  test('karşı teklif için bakiye yetmezse satış bekler, bakiye tamamlanınca sonuçlanır', async () => {
    const fixture = await setup(700_000, 'counter-funds');
    const offerId = await fixture.buyer.mutation(api.offers.submit, {
      listingGameId: fixture.listingGameId, amount: 700_000,
    });
    await fixture.seller.mutation(api.offers.respond, {
      offerId, action: 'counter', counterAmount: 750_000,
    });

    expect(await fixture.buyer.mutation(api.offers.respond, {
      offerId, action: 'accept_counter',
    })).toEqual({ outcome: 'awaiting_funds', price: 750_000 });
    expect((await fixture.t.run((ctx) => ctx.db.get(offerId)))?.paymentAmount).toBe(750_000);
    expect((await fixture.t.run((ctx) => ctx.db.get(fixture.vehicleId)))?.ownerId).toBe(fixture.sellerId);
    expect((await fixture.buyer.query(api.saleCelebrations.pendingTransactions, {})).items).toEqual([]);

    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 800_000 }));
    await fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId });
    expect(await fixture.seller.mutation(api.offers.completeAfterFunds, { offerId }))
      .toEqual({ outcome: 'completed', price: 750_000 });
    expect((await fixture.t.run((ctx) => ctx.db.get(fixture.vehicleId)))?.ownerId).toBe(fixture.buyerId);
    expect((await fixture.buyer.query(api.saleCelebrations.pendingTransactions, {})).items)
      .toMatchObject([{ kind: 'purchase', proceeds: -750_000 }]);
  });

  test('kimlikle erişim yalnız görünür katılımcıya açık; gizleme ve engel geçerli', async () => {
    const fixture = await setup(800_000, 'by-id-visibility');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    const strangerUserId = await fixture.t.run((ctx) => ctx.db.insert('users', {}));
    const stranger = fixture.t.withIdentity({ subject: strangerUserId });
    expect((await fixture.buyer.query(api.offers.byId, { offerId }))?.id).toBe(offerId);
    expect((await fixture.seller.query(api.offers.byId, { offerId }))?.id).toBe(offerId);
    expect(await stranger.query(api.offers.byId, { offerId })).toBeNull();

    await fixture.t.run((ctx) => ctx.db.insert('playerBlocks', {
      blockerId: fixture.sellerId, blockedId: fixture.buyerId, createdAt: Date.now(),
    }));
    expect(await fixture.buyer.query(api.offers.byId, { offerId })).toBeNull();
    expect(await fixture.seller.query(api.offers.byId, { offerId })).toBeNull();
    await fixture.t.run(async (ctx) => {
      const block = await ctx.db.query('playerBlocks').first();
      if (block) await ctx.db.delete(block._id);
      await ctx.db.patch(offerId, { status: 'rejected', hiddenForIds: [fixture.buyerId] });
    });
    expect(await fixture.buyer.query(api.offers.byId, { offerId })).toBeNull();
    expect((await fixture.seller.query(api.offers.byId, { offerId }))?.id).toBe(offerId);
  });

  test('sonuçlanan teklif yalnızca kaldıran oyuncunun listesinde gizlenir', async () => {
    const fixture = await setup(800_000, 'hide-resolved');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await expect(fixture.buyer.mutation(api.offers.hideResolved, { offerId })).rejects.toThrow('Devam eden teklif');
    await fixture.seller.mutation(api.offers.respond, { offerId, action: 'reject' });
    await fixture.buyer.mutation(api.offers.hideResolved, { offerId });
    const args = { paginationOpts: { numItems: 10, cursor: null } };
    expect((await fixture.buyer.query(api.offers.mineAsBuyerPaged, args)).page).toHaveLength(0);
    expect((await fixture.seller.query(api.offers.mineAsSellerPaged, args)).page.map((offer) => offer.id)).toContain(offerId);
    expect((await fixture.buyer.query(api.offers.mine, {}))).toHaveLength(0);
    expect((await fixture.buyer.query(api.offers.forListing, { listingGameId: fixture.listingGameId })).map((offer) => offer.id)).not.toContain(offerId);
    expect((await fixture.t.run((ctx) => ctx.db.get(offerId)))?.status).toBe('rejected');
  });

  test('teklif anında bakiye ister ama parayı bloke etmez', async () => {
    const fixture = await setup(700_000, 'no-hold');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    const secondListingGameId = 'offer-listing-no-hold-2';
    await fixture.t.run(async (ctx) => {
      const secondVehicleGameId = 'offer-vehicle-no-hold-2';
      await ctx.db.insert('vehicles', {
        gameId: secondVehicleGameId, brand: 'Test', model: 'İkinci', trim: 'Standart', year: 2025,
        mileage: 20_000, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 850_000, lastSalePrice: 650_000, rarity: 'standard', ownerType: 'player',
        ownerId: fixture.sellerId, ownerName: 'Satıcı',
        ownershipHistory: [{ id: 'own-no-hold-2', ownerType: 'player' as const, ownerId: fixture.sellerId, ownerName: 'Satıcı', acquiredAt: Date.now() - 10_000, acquiredPrice: 650_000 }],
        createdAt: Date.now() - 10_000,
      });
      await ctx.db.insert('listings', {
        gameId: secondListingGameId, vehicleGameId: secondVehicleGameId, title: 'İkinci teklif ilanı', brand: 'Test', model: 'İkinci', trim: 'Standart',
        year: 2025, mileage: 20_000, price: 800_000, location: 'İstanbul', sellerType: 'player' as const,
        sellerId: fixture.sellerId, sellerName: 'Satıcı', sellerRating: 5, status: 'active' as const,
        fuel: 'Benzin', transmission: 'Otomatik', color: 'black', rarity: 'standard', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
    });
    await fixture.buyer.mutation(api.offers.submit, { listingGameId: secondListingGameId, amount: 650_000 });
    const legacyOffers = await fixture.buyer.query(api.offers.mine, {});
    expect(legacyOffers).toHaveLength(2);
    expect(legacyOffers.map((offer) => offer.listingGameId)).toEqual(expect.arrayContaining([
      fixture.listingGameId,
      secondListingGameId,
    ]));
    const state = await fixture.t.run(async (ctx) => ({
      buyer: await ctx.db.get(fixture.buyerId),
      offer: await ctx.db.get(offerId),
      sellerNotices: await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', fixture.sellerId)).take(10),
    }));
    expect(state.buyer?.balance).toBe(700_000);
    expect(state.offer?.expiresAt! - state.offer?.createdAt!).toBe(OFFER_RULES.ttlMs);
    expect(state.sellerNotices.some((notice) => notice.type === 'offer' && notice.targetPath === `/offer/${fixture.listingGameId}?offerId=${offerId}`)).toBe(true);

    const insufficient = await setup(699_999, 'submit-insufficient');
    await expect(insufficient.buyer.mutation(api.offers.submit, { listingGameId: insufficient.listingGameId, amount: 700_000 }))
      .rejects.toThrow('bakiyen yetersiz');
  });

  test('24 saat dolunca teklif istemcide süresi dolmuş görünür ve işlem kabul etmez', async () => {
    const fixture = await setup(800_000, 'expired');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await fixture.t.run((ctx) => ctx.db.patch(offerId, { expiresAt: Date.now() - 1 }));
    const offers = await fixture.buyer.query(api.offers.forListing, { listingGameId: fixture.listingGameId });
    expect(offers[0]?.status).toBe('expired');
    const result = await fixture.seller.mutation(api.offers.respond, { offerId, action: 'accept' });
    expect(result).toEqual({ outcome: 'expired' });
    expect((await fixture.t.run((ctx) => ctx.db.get(offerId)))?.status).toBe('expired');
  });

  test('bakiye bekleyen teklif süresi dolunca aynı ilana yeni teklif verilebilir', async () => {
    const fixture = await setup(800_000, 'expired-payment');
    const oldOfferId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 100_000 }));
    expect(await fixture.seller.mutation(api.offers.respond, { offerId: oldOfferId, action: 'accept' }))
      .toMatchObject({ outcome: 'awaiting_funds' });
    await fixture.t.run(async (ctx) => {
      await ctx.db.patch(oldOfferId, { expiresAt: Date.now() - 1 });
      await ctx.db.patch(fixture.buyerId, { balance: 800_000 });
    });
    expect((await fixture.buyer.query(api.offers.byId, { offerId: oldOfferId }))?.status).toBe('expired');
    expect((await fixture.t.run((ctx) => ctx.db.get(oldOfferId)))?.paymentState).toBe('awaiting_buyer_funds');

    const newOfferId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    expect(newOfferId).not.toBe(oldOfferId);
    const notices = await fixture.t.run((ctx) => ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', fixture.sellerId)).take(10));
    expect(notices.some((notice) => notice.type === 'offer' && notice.targetPath === `/offer/${fixture.listingGameId}?offerId=${newOfferId}`)).toBe(true);
  });

  test('satıcı kabulünde yetersiz bakiyeyi kaydeder ve alıcıya yönlendirmeli bildirim yollar', async () => {
    const fixture = await setup(800_000, 'funds-required');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 100_000 }));

    const result = await fixture.seller.mutation(api.offers.respond, { offerId, action: 'accept' });
    expect(result).toEqual({ outcome: 'awaiting_funds', price: 700_000 });
    const state = await fixture.t.run(async (ctx) => ({
      offer: await ctx.db.get(offerId),
      vehicle: await ctx.db.get(fixture.vehicleId),
      notices: await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', fixture.buyerId)).take(10),
      transactions: await ctx.db.query('transactions').withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', fixture.listingGameId)).take(5),
    }));
    expect(state.offer).toMatchObject({ status: 'pending', paymentState: 'awaiting_buyer_funds', paymentAmount: 700_000 });
    expect(state.vehicle?.ownerId).toBe(fixture.sellerId);
    expect(state.transactions).toHaveLength(0);
    expect(state.notices.some((notice) => notice.type === 'offer_funds_required' && notice.targetPath === `/offer/${fixture.listingGameId}?offerId=${offerId}`)).toBe(true);
  });

  test('alıcı yalnız yeterli bakiyeyle ve sınırlar içinde satıcıya yeniden bildirim yollar', async () => {
    const fixture = await setup(800_000, 'ready-limit');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 100_000 }));
    await fixture.seller.mutation(api.offers.respond, { offerId, action: 'accept' });
    await expect(fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId })).rejects.toThrow('daha bulunmalı');

    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 800_000 }));
    await fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId });
    await expect(fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId })).rejects.toThrow('dakika sonra');

    for (let expectedCount = 2; expectedCount <= OFFER_RULES.fundsReadyNotificationLimit; expectedCount += 1) {
      await fixture.t.run((ctx) => ctx.db.patch(offerId, { lastFundsReadyNotifiedAt: Date.now() - OFFER_RULES.fundsReadyNotificationCooldownMs - 1 }));
      const result = await fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId });
      expect(result.notificationCount).toBe(expectedCount);
    }
    await fixture.t.run((ctx) => ctx.db.patch(offerId, { lastFundsReadyNotifiedAt: Date.now() - OFFER_RULES.fundsReadyNotificationCooldownMs - 1 }));
    await expect(fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId })).rejects.toThrow('hakkın doldu');

    const state = await fixture.t.run(async (ctx) => ({
      offer: await ctx.db.get(offerId),
      sellerNotices: await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', fixture.sellerId)).take(20),
    }));
    expect(state.offer).toMatchObject({ paymentState: 'buyer_ready', fundsReadyNotificationCount: 3 });
    expect(state.sellerNotices.filter((notice) => notice.type === 'offer_buyer_ready')).toHaveLength(3);
  });

  test('alıcı hazır bildiriminden sonra satıcı satışın tamamını atomik olarak bitirir', async () => {
    const fixture = await setup(800_000, 'complete');
    const offerId = await fixture.buyer.mutation(api.offers.submit, { listingGameId: fixture.listingGameId, amount: 700_000 });
    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 100_000 }));
    await fixture.seller.mutation(api.offers.respond, { offerId, action: 'accept' });
    await fixture.t.run((ctx) => ctx.db.patch(fixture.buyerId, { balance: 800_000 }));
    await fixture.buyer.mutation(api.offers.notifyFundsReady, { offerId });

    const result = await fixture.seller.mutation(api.offers.completeAfterFunds, { offerId });
    expect(result).toEqual({ outcome: 'completed', price: 700_000 });
    const state = await fixture.t.run(async (ctx) => ({
      offer: await ctx.db.get(offerId),
      buyer: await ctx.db.get(fixture.buyerId),
      vehicle: await ctx.db.get(fixture.vehicleId),
      listing: await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', fixture.listingGameId)).unique(),
      transactions: await ctx.db.query('transactions').withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', fixture.listingGameId)).take(5),
    }));
    expect(state.offer?.status).toBe('accepted');
    expect(state.offer?.paymentState).toBeUndefined();
    expect(state.vehicle?.ownerId).toBe(fixture.buyerId);
    expect(state.listing?.status).toBe('closed');
    expect(state.transactions).toHaveLength(1);
    expect(state.buyer?.balance).toBeLessThan(800_000);
  });
});
