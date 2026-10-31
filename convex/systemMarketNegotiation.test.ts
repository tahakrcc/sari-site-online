import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api, internal } from './_generated/api';
import { DEFAULT_SELLER_BANDS } from '../shared/systemSellerPolicy';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, displayName: string, username: string, role: 'player' | 'admin' | 'owner' = 'player') {
  return {
    userId, role, displayName, username, city: 'İstanbul', balance: 2_000_000,
    xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
    successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'default', unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [], avatarInitials: displayName.slice(0, 2).toUpperCase(),
    createdAt: Date.now(),
  };
}

function vehicleDocument(gameId: string, ownerType: 'player' | 'system', ownerId: string, ownerName: string, marketValue: number) {
  return {
    gameId, brand: 'Test', model: gameId.endsWith('1') ? 'Sistem' : 'Oyuncu', trim: 'Standart',
    year: 2025, mileage: 10_000, color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue, lastSalePrice: marketValue, rarity: 'standard', ownerType, ownerId, ownerName,
    ownershipHistory: [{ id: `own-${gameId}`, ownerType, ownerId, ownerName, acquiredAt: Date.now() - 10_000, acquiredPrice: marketValue }],
    createdAt: Date.now(),
  };
}

function systemListing(vehicleGameId: string) {
  return {
    gameId: 'system-negotiation-listing', vehicleGameId, title: 'Sistem Pazarı aracı',
    brand: 'Test', model: 'Sistem', trim: 'Standart', year: 2025, mileage: 10_000,
    price: 900_000, location: 'İstanbul', sellerType: 'system' as const,
    sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
    status: 'active' as const, fuel: 'Benzin', transmission: 'Otomatik', color: 'white',
    rarity: 'standard', postedAtLabel: 'Bugün', publishedAt: Date.now(),
  };
}

async function seed() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const buyerUserId = await ctx.db.insert('users', {});
    const adminUserId = await ctx.db.insert('users', {});
    const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Oyuncu', 'oyuncu'));
    const adminId = await ctx.db.insert('players', playerDocument(adminUserId, 'ADMİN', 'admin-tk', 'owner'));
    const targetId = await ctx.db.insert('vehicles', vehicleDocument('SSO-SYSTEM-0001', 'system', 'system-market', 'Sistem Pazarı', 900_000));
    const offeredId = await ctx.db.insert('vehicles', vehicleDocument('SSO-PLAYER-0002', 'player', buyerId, 'Oyuncu', 600_000));
    await ctx.db.insert('listings', systemListing('SSO-SYSTEM-0001'));
    return { buyerUserId, adminUserId, buyerId, adminId, targetId, offeredId };
  });
  return { t, ...ids };
}

describe('Sistem Pazarı pazarlık yönlendirmesi', () => {
  test('bot 720 bin teklifine 810 bin karşı teklif verir ve alıcının 765 binlik yeni teklifini kabul eder', async () => {
    const { t, buyerUserId, buyerId, targetId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    await t.run(ctx => ctx.db.insert('systemSellerSettings', { key: 'default', enabled: true, dryRun: false,
      minimumReplySeconds: 60, maximumReplySeconds: 180, autoInspection: true, followupLimit: 2,
      tradeAutoAccept: false, bands: DEFAULT_SELLER_BANDS, updatedAt: Date.now() }));
    const offerId = await buyer.mutation(api.offers.submit, { listingGameId: 'system-negotiation-listing', amount: 720_000 });
    const first = await t.run(ctx => ctx.db.get(offerId));
    await t.mutation(internal.systemSeller.handleOffer, { offerId, expectedUpdatedAt: first!.updatedAt });
    expect(await t.run(ctx => ctx.db.get(offerId))).toMatchObject({ status: 'countered', counterAmount: 810_000 });
    await buyer.mutation(api.offers.respond, { offerId, action: 'buyer_counter', counterAmount: 765_000 });
    const second = await t.run(ctx => ctx.db.get(offerId));
    await t.mutation(internal.systemSeller.handleOffer, { offerId, expectedUpdatedAt: second!.updatedAt });
    expect(await t.run(ctx => ctx.db.get(offerId))).toMatchObject({ status: 'accepted' });
    expect((await t.run(ctx => ctx.db.get(targetId)))?.ownerId).toBe(buyerId);
  });

  test('sistem ilanı ekspertiz isteği 3 saniyelik işte onaylanır; yalnız ilgili alıcı kullanabilir', async () => {
    const { t, buyerUserId, buyerId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    await t.run(ctx => ctx.db.insert('systemSellerSettings', { key: 'default', enabled: true, dryRun: false,
      minimumReplySeconds: 60, maximumReplySeconds: 180, autoInspection: true, followupLimit: 2,
      tradeAutoAccept: false, bands: DEFAULT_SELLER_BANDS, updatedAt: Date.now() }));
    const threadId = await buyer.mutation(api.messaging.ensureThread, { otherPlayerId: 'system-market', listingGameId: 'system-negotiation-listing' });
    await buyer.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_request', listingGameId: 'system-negotiation-listing' });
    expect(await buyer.query(api.inspections.permissionForListing, { listingGameId: 'system-negotiation-listing' })).toBe('pending');
    await expect(buyer.mutation(api.inspections.beginInspection, { listingGameId: 'system-negotiation-listing' })).rejects.toThrow('onay');
    await t.mutation(internal.systemSeller.approveInspection, { listingGameId: 'system-negotiation-listing', buyerId, threadId });
    expect(await buyer.query(api.inspections.permissionForListing, { listingGameId: 'system-negotiation-listing' })).toBe('approved');
  });

  test('takasın toplam değerini hesaplar ve nakit farkına karşı teklif verir', async () => {
    const { t, buyerUserId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    await t.run(ctx => ctx.db.insert('systemSellerSettings', { key: 'default', enabled: true, dryRun: false,
      minimumReplySeconds: 60, maximumReplySeconds: 180, autoInspection: true, followupLimit: 2,
      tradeAutoAccept: false, bands: DEFAULT_SELLER_BANDS, updatedAt: Date.now() }));
    const tradeOfferId = await buyer.mutation(api.tradeOffers.submit, {
      listingGameId: 'system-negotiation-listing', offeredVehicleGameId: 'SSO-PLAYER-0002', cashAmount: 100_000,
    });
    const offer = await t.run(ctx => ctx.db.get(tradeOfferId));
    await t.mutation(internal.systemSeller.handleTrade, { tradeOfferId, expectedUpdatedAt: offer!.updatedAt });
    expect(await t.run(ctx => ctx.db.get(tradeOfferId))).toMatchObject({ status: 'countered', counterCashAmount: 165_000 });
  });

  test('yönetici devralınca bekleyen bot fiyat teklifine müdahale etmez', async () => {
    const { t, buyerUserId, adminId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    await t.run(ctx => ctx.db.insert('systemSellerSettings', { key: 'default', enabled: true, dryRun: false,
      minimumReplySeconds: 60, maximumReplySeconds: 180, autoInspection: true, followupLimit: 2,
      tradeAutoAccept: false, bands: DEFAULT_SELLER_BANDS, updatedAt: Date.now() }));
    const offerId = await buyer.mutation(api.offers.submit, { listingGameId: 'system-negotiation-listing', amount: 720_000 });
    const offer = await t.run(ctx => ctx.db.get(offerId));
    await t.run(ctx => ctx.db.insert('systemSellerControls', { listingGameId: 'system-negotiation-listing', mode: 'manual', updatedBy: adminId, updatedAt: Date.now() }));
    await t.mutation(internal.systemSeller.handleOffer, { offerId, expectedUpdatedAt: offer!.updatedAt });
    expect(await t.run(ctx => ctx.db.get(offerId))).toMatchObject({ status: 'pending' });
  });
  test('hurdalık ilanında mesaj, fiyat teklifi, takas ve ekspertiz kapalıdır', async () => {
    const { t, buyerUserId } = await seed();
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'system-negotiation-listing')).unique();
      if (!listing) throw new Error('Test ilanı bulunamadı.');
      await ctx.db.patch(listing._id, { category: 'scrap', sellerId: 'system-scrap', sellerName: 'Hurdalık' });
    });
    const buyer = t.withIdentity({ subject: buyerUserId });

    await expect(buyer.mutation(api.offers.submit, { listingGameId: 'system-negotiation-listing', amount: 800_000 })).rejects.toThrow('Hurdalık');
    await expect(buyer.mutation(api.messaging.ensureThread, { otherPlayerId: 'system-scrap', listingGameId: 'system-negotiation-listing' })).rejects.toThrow('Hurdalık');
    await expect(buyer.mutation(api.tradeOffers.submit, { listingGameId: 'system-negotiation-listing', offeredVehicleGameId: 'SSO-PLAYER-0002', cashAmount: 0 })).rejects.toThrow('Hurdalık');
    await expect(buyer.mutation(api.inspections.beginInspection, { listingGameId: 'system-negotiation-listing' })).rejects.toThrow('Hurdalık');
    await expect(buyer.mutation(api.inspections.runInspection, { listingGameId: 'system-negotiation-listing' })).rejects.toThrow();
    expect((await buyer.query(api.tradeOffers.myEligibleVehiclesPaged, {
      listingGameId: 'system-negotiation-listing',
      paginationOpts: { numItems: 20, cursor: null },
    })).page).toEqual([]);
  });

  test('fiyat teklifini admin hesabına düşürür ve admin karşı teklif verebilir', async () => {
    const { t, buyerUserId, adminUserId, buyerId, adminId, targetId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    const admin = t.withIdentity({ subject: adminUserId });

    const offerId = await buyer.mutation(api.offers.submit, { listingGameId: 'system-negotiation-listing', amount: 800_000 });
    expect(await t.run((ctx) => ctx.db.get(offerId))).toMatchObject({ sellerType: 'system', sellerId: adminId, status: 'pending' });
    expect((await admin.query(api.offers.mineAsSellerPaged, { paginationOpts: { numItems: 20, cursor: null } })).page.map((offer) => offer._id)).toContain(offerId);

    await admin.mutation(api.offers.respond, { offerId, action: 'counter', counterAmount: 850_000 });
    expect(await t.run((ctx) => ctx.db.get(offerId))).toMatchObject({ status: 'countered', counterAmount: 850_000 });
    await buyer.mutation(api.offers.respond, { offerId, action: 'accept_counter' });
    const completed = await t.run(async (ctx) => ({
      offer: await ctx.db.get(offerId),
      vehicle: await ctx.db.get(targetId),
      transactions: await ctx.db.query('transactions').withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', 'system-negotiation-listing')).take(5),
    }));
    expect(completed.offer?.status).toBe('accepted');
    expect(completed.vehicle?.ownerId).toBe(buyerId);
    expect(completed.transactions[0]).toMatchObject({ sellerType: 'system', sellerId: 'system-market', source: 'offer', price: 850_000 });
  });

  test('sistem ilanı sohbetini gerçek admin hesabına açar ve bot cevabı üretmez', async () => {
    const { t, buyerUserId, adminUserId, buyerId, adminId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    const admin = t.withIdentity({ subject: adminUserId });

    const threadId = await buyer.mutation(api.messaging.ensureThread, { otherPlayerId: 'system-market', listingGameId: 'system-negotiation-listing' });
    await buyer.mutation(api.messaging.sendPreset, { threadId, presetId: 'last_price', listingGameId: 'system-negotiation-listing' });
    const storedAfterBuyer = await t.run((ctx) => ctx.db.get(threadId));
    expect([storedAfterBuyer?.participant1Id, storedAfterBuyer?.participant2Id]).toEqual(expect.arrayContaining([buyerId, adminId]));
    expect(storedAfterBuyer?.messages).toHaveLength(1);
    const adminThreads = await admin.query(
      adminId < buyerId ? api.messaging.myThreadsAsParticipant1Paged : api.messaging.myThreadsAsParticipant2Paged,
      { paginationOpts: { numItems: 20, cursor: null } },
    );
    expect(adminThreads.page[0]?.id).toEqual(threadId);

    await admin.mutation(api.messaging.sendPreset, { threadId, presetId: 'final_price', listingGameId: 'system-negotiation-listing' });
    const storedAfterAdmin = await t.run((ctx) => ctx.db.get(threadId));
    expect(storedAfterAdmin?.messages[storedAfterAdmin.messages.length - 1]?.senderId).toBe(adminId);
  });

  test('takas isteğini admin hesabına düşürür; kabul edilince oyuncu aracı sisteme geçer', async () => {
    const { t, buyerUserId, adminUserId, buyerId, adminId, targetId, offeredId } = await seed();
    const buyer = t.withIdentity({ subject: buyerUserId });
    const admin = t.withIdentity({ subject: adminUserId });

    const tradeOfferId = await buyer.mutation(api.tradeOffers.submit, {
      listingGameId: 'system-negotiation-listing',
      offeredVehicleGameId: 'SSO-PLAYER-0002',
      cashAmount: 100_000,
    });
    expect(await t.run((ctx) => ctx.db.get(tradeOfferId))).toMatchObject({ recipientId: adminId, status: 'pending' });
    expect((await admin.query(api.tradeOffers.mineAsRecipientPaged, { paginationOpts: { numItems: 20, cursor: null } })).page.map((offer) => offer._id)).toContain(tradeOfferId);

    await admin.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'accept' });
    const result = await t.run(async (ctx) => ({
      buyer: await ctx.db.get(buyerId), admin: await ctx.db.get(adminId),
      target: await ctx.db.get(targetId), offered: await ctx.db.get(offeredId),
      offer: await ctx.db.get(tradeOfferId),
    }));
    expect(result.target?.ownerId).toBe(buyerId);
    expect(result.offered).toMatchObject({ ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı' });
    expect(result.offer?.status).toBe('accepted');
    expect(result.buyer?.balance).toBe(1_891_000);
    expect(result.admin?.balance).toBe(2_000_000);
  });
});
