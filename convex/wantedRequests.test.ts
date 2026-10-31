import { readSystemMetrics } from './lib/shardedMetrics';
/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import schema from './schema';
import { wantedVehicleKey } from '../shared/wantedMatching';

const defaults = {
  role: 'player' as const, avatarInitials: 'TK', city: 'Adana', balance: 1_000_000,
  xp: 0, level: 1, levelTitle: 'Sürücü', reputationRating: 5, reputationReviewCount: 0,
  purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0,
  totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
  profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [],
};
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const buyerUser = await ctx.db.insert('users', {});
    const sellerUser = await ctx.db.insert('users', {});
    const buyerId = await ctx.db.insert('players', { ...defaults, userId: buyerUser, displayName: 'Alıcı', username: 'alici', createdAt: Date.now() });
    const sellerId = await ctx.db.insert('players', { ...defaults, userId: sellerUser, displayName: 'Satıcı', username: 'satici', createdAt: Date.now() });
    await ctx.db.insert('vehicles', {
      gameId: 'wanted-car', brand: 'Aurin', model: 'A4', trim: 'S-line', year: 2022,
      mileage: 30_000, color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
      marketValue: 1_000_000, lastSalePrice: 500_000, rarity: 'standard',
      ownerType: 'player', ownerId: sellerId, ownerName: 'Satıcı', ownershipHistory: [], createdAt: Date.now(),
      wantedMatchKey: wantedVehicleKey('Aurin', 'A4'),
    });
    return { buyerUser, sellerUser, buyerId, sellerId };
  });
  return { t, ids, buyer: t.withIdentity({ subject: ids.buyerUser }), seller: t.withIdentity({ subject: ids.sellerUser }) };
}

describe('blokeli alım ilanları', () => {
  test('yeni ilan fiyatını kayıtlı piyasanın %80–%120 aralığında tutar', async () => {
    const { t, buyer, ids } = await setup();
    await t.run(async ctx => {
      await ctx.db.insert('vehicleCatalog', { brand: 'Aurin', model: 'A4', model3d: 'aurin-a4', category: 'automobile',
        bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, createdAt: Date.now() });
      await ctx.db.patch(ids.buyerId, { balance: 2_000_000 });
    });
    expect(await buyer.query(api.wantedRequests.priceRange, { brand: 'Aurin', model: 'A4' }))
      .toEqual({ marketValue: 1_000_000, min: 800_000, max: 1_200_000 });
    await expect(buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 799_999, priceRangeVersion: 1 })).rejects.toThrow('%80');
    await expect(buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 1_200_001, priceRangeVersion: 1 })).rejects.toThrow('%80');
    await expect(buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 800_000, priceRangeVersion: 1 })).resolves.toBeDefined();
  });

  test('oluşturma, çift harcamayı önleme ve iptal blokeyi eksiksiz çözer', async () => {
    const { t, buyer, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    let player = await t.run(ctx => ctx.db.get(ids.buyerId));
    expect(player).toMatchObject({ balance: 400_000, blockedBalance: 600_000 });
    await expect(buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 500_000 })).rejects.toThrow();
    await buyer.mutation(api.wantedRequests.close, { requestId });
    await buyer.mutation(api.wantedRequests.close, { requestId });
    player = await t.run(ctx => ctx.db.get(ids.buyerId));
    expect(player).toMatchObject({ balance: 1_000_000, blockedBalance: 0 });
    expect(await t.run(ctx => ctx.db.get(requestId))).toMatchObject({
      status: 'closed',
      closedReason: 'user_cancelled',
    });
  });

  test('genel talepler kendi talebini de gösterir ve markaya göre filtrelenir', async () => {
    const { buyer, seller } = await setup();
    await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    const paginationOpts = { cursor: null, numItems: 10 };
    expect((await buyer.query(api.wantedRequests.browse, { paginationOpts })).page).toHaveLength(1);
    expect((await seller.query(api.wantedRequests.browse, { paginationOpts })).page).toHaveLength(1);
    expect((await seller.query(api.wantedRequests.browse, { paginationOpts, brand: 'Aurin' })).page).toHaveLength(1);
    expect((await seller.query(api.wantedRequests.browse, { paginationOpts, brand: 'BMV' })).page).toHaveLength(0);
  });

  test('süresi dolan talep cron çalışmadan genel listede görünmez', async () => {
    const { t, buyer, seller } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await t.run(ctx => ctx.db.patch(requestId, { expiresAt: Date.now() - 1 }));
    const page = await seller.query(api.wantedRequests.browse, { paginationOpts: { cursor: null, numItems: 10 } });
    expect(page.page).toEqual([]);
    expect((await t.run(ctx => ctx.db.get(requestId)))?.status).toBe('active');
  });

  test('süresi dolan talepler ilk sayfadaki geçerli talepleri gizlemez', async () => {
    const { t, seller, ids } = await setup();
    const now = Date.now();
    await t.run(async ctx => {
      await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 100_000, status: 'active', createdAt: now - 2,
        expiresAt: now + 60_000,
      });
      await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 200_000, status: 'active', createdAt: now - 1,
        expiresAt: now - 1,
      });
    });
    const paginationOpts = { cursor: null, numItems: 1 };
    for (const brand of [undefined, 'Aurin']) {
      const result = await seller.query(api.wantedRequests.browse, { paginationOpts, brand });
      expect(result.page.map(row => row.price)).toEqual([100_000]);
    }
  });

  test('engellenen alıcıların talepleri sonraki sayfadaki görünür talebi gizlemez', async () => {
    const { t, seller, ids } = await setup();
    const now = Date.now();
    await t.run(async ctx => {
      await ctx.db.insert('playerBlocks', { blockerId: ids.sellerId, blockedId: ids.buyerId, createdAt: now });
      await ctx.db.insert('wantedRequests', {
        buyerId: ids.sellerId, buyerName: 'Satıcı', brand: 'Aurin', model: 'A4',
        price: 321_000, status: 'active', createdAt: now,
        expiresAt: now + 60_000,
      });
      for (let index = 0; index < 20; index += 1) await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 100_000 + index, status: 'active', createdAt: now + index,
        expiresAt: now + 120_000 + index,
      });
    });
    for (const brand of [undefined, 'Aurin']) {
      const result = await seller.query(api.wantedRequests.browse, {
        brand, paginationOpts: { cursor: null, numItems: 20 },
      });
      expect(result.page.map(row => row.price)).toEqual([321_000]);
      expect(result.isDone).toBe(true);
    }
  });

  test('çok sayıda gizli talepten sonra geçerli talep sonraki sayfadan açılır', async () => {
    const { t, seller, ids } = await setup();
    const now = Date.now();
    await t.run(async ctx => {
      await ctx.db.insert('playerBlocks', { blockerId: ids.sellerId, blockedId: ids.buyerId, createdAt: now });
      await ctx.db.insert('wantedRequests', {
        buyerId: ids.sellerId, buyerName: 'Satıcı', brand: 'Aurin', model: 'A4',
        price: 321_000, status: 'active', createdAt: now,
        expiresAt: now + 60_000,
      });
      for (let index = 0; index < 100; index += 1) await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 100_000 + index, status: 'active', createdAt: now + index,
        expiresAt: now + 120_000 + index,
      });
    });
    const first = await seller.query(api.wantedRequests.browse, {
      paginationOpts: { cursor: null, numItems: 20 },
    });
    expect(first.page).toEqual([]);
    expect(first.isDone).toBe(false);
    const next = await seller.query(api.wantedRequests.browse, {
      paginationOpts: { cursor: first.continueCursor, numItems: 20 },
    });
    expect(next.page.map(row => row.price)).toEqual([321_000]);
  });

  test('alım talebine uygun eski araç, garajın ilk sayfasında olmayan araçlar arasında kaybolmaz', async () => {
    const { t, buyer, seller, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await t.run(async ctx => {
      for (let index = 0; index < 45; index++) await ctx.db.insert('vehicles', {
        gameId: `other-${index}`, brand: 'Fiot', model: 'Egeo', trim: 'Standart', year: 2022,
        mileage: 10_000, color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 500_000, lastSalePrice: 400_000, rarity: 'standard',
        ownerType: 'player', ownerId: ids.sellerId, ownerName: 'Satıcı', ownershipHistory: [], createdAt: Date.now(),
      });
    });
    const firstPage = await seller.query(api.vehicles.minePaged, {
      paginationOpts: { cursor: null, numItems: 10 }, wantedRequestId: requestId,
    });
    expect(firstPage.page).toEqual([]);
    let page = firstPage;
    const found = [...page.page];
    while (!page.isDone) {
      page = await seller.query(api.vehicles.minePaged, {
        paginationOpts: { cursor: page.continueCursor, numItems: 10 }, wantedRequestId: requestId,
      });
      found.push(...page.page);
    }
    expect(found.map(vehicle => vehicle.id)).toEqual(['wanted-car']);

    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'wanted-car')).unique();
      if (!vehicle) throw new Error('Test aracı bulunamadı.');
      await ctx.db.patch(vehicle._id, {
        availabilityVersion: 1,
        availability: { activeListingGameId: 'active-listing', hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, updatedAt: Date.now() },
      });
    });
    let listed = await seller.query(api.vehicles.minePaged, {
      paginationOpts: { cursor: null, numItems: 10 }, wantedRequestId: requestId,
    });
    const listedVehicles = [...listed.page];
    while (!listed.isDone) {
      listed = await seller.query(api.vehicles.minePaged, {
        paginationOpts: { cursor: listed.continueCursor, numItems: 10 }, wantedRequestId: requestId,
      });
      listedVehicles.push(...listed.page);
    }
    expect(listedVehicles).toMatchObject([{ id: 'wanted-car', listingEligibility: 'listed' }]);
  });

  test('eski kayıtlarda marka/model yazımı farklı olsa da araç bulunur ve satılabilir', async () => {
    const { t, buyer, seller } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, {
      brand: ' aurin ', model: 'a4', price: 600_000,
    });
    await t.run(async ctx => {
      const car = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'wanted-car')).unique();
      if (!car) throw new Error('Test aracı bulunamadı.');
      await ctx.db.patch(car._id, { wantedMatchKey: undefined });
    });
    const before = await seller.query(api.vehicles.minePaged, {
      paginationOpts: { cursor: null, numItems: 10 }, wantedRequestId: requestId,
    });
    expect(before.page.map(vehicle => vehicle.id)).toEqual(['wanted-car']);
    const migration = await t.mutation(makeFunctionReference<'mutation', { cursor?: string }, { scanned: number; patched: number; isDone: boolean }>('migrations/backfillWantedVehicleKeys:run'), {});
    expect(migration.patched).toBeGreaterThan(0);
    expect(migration.isDone).toBe(true);
    const page = await seller.query(api.vehicles.minePaged, {
      paginationOpts: { cursor: null, numItems: 10 }, wantedRequestId: requestId,
    });
    expect(page.page.map(vehicle => vehicle.id)).toContain('wanted-car');
    await expect(seller.mutation(api.wantedRequests.sellNow, { requestId, vehicleGameId: 'wanted-car' })).resolves.toBeNull();
  });

  test('eski istemcinin yıl alanları saklanmaz ve araç eşleşmesini etkilemez', async () => {
    const { t, buyer, seller } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, {
      brand: 'Aurin', model: 'A4', price: 600_000, minYear: 2030, maxYear: 2035,
    });
    const request = await t.run(ctx => ctx.db.get(requestId));
    expect(request?.minYear).toBeUndefined();
    expect(request?.maxYear).toBeUndefined();
    await expect(seller.mutation(api.wantedRequests.sellNow, { requestId, vehicleGameId: 'wanted-car' })).resolves.toBeNull();
  });

  test('bloke, iade ve satış işlemlerinde para arzı kullanılabilir bakiyeyle eşleşir', async () => {
    const { t, buyer, seller, ids } = await setup();
    await t.run(ctx => ctx.db.insert('systemMetrics', {
      key: 'global', totalPlayers: 2, totalAdmins: 0, totalGalleries: 0,
      totalVehicles: 1, playerOwnedVehicles: 1, activeListings: 0, systemListings: 0,
      openReports: 0, moneySupply: 2_000_000, transactionsTotal: 0,
      totalTradeVolume: 0, updatedAt: Date.now(),
    }));
    const supply = () => t.run(async ctx => {
      const metrics = await readSystemMetrics(ctx);
      const buyerRow = await ctx.db.get(ids.buyerId);
      const sellerRow = await ctx.db.get(ids.sellerId);
      return { recorded: metrics!.moneySupply, actual: buyerRow!.balance + sellerRow!.balance };
    });
    const cancelledId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    expect(await supply()).toEqual({ recorded: 1_400_000, actual: 1_400_000 });
    await buyer.mutation(api.wantedRequests.close, { requestId: cancelledId });
    expect(await supply()).toEqual({ recorded: 2_000_000, actual: 2_000_000 });
    const soldId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await seller.mutation(api.wantedRequests.sellNow, { requestId: soldId, vehicleGameId: 'wanted-car' });
    const afterSale = await supply();
    expect(afterSale.recorded).toBe(afterSale.actual);
  });

  test('eski aktif talepler yeni kapalı kayıtların arkasında kalsa da üç talep sınırı korunur', async () => {
    const { t, buyer, ids } = await setup();
    await t.run(async ctx => {
      const now = Date.now();
      for (let index = 0; index < 3; index++) await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 1_000, status: 'active', createdAt: now - 10_000 + index,
        expiresAt: now + 60_000,
      });
      for (let index = 0; index < 30; index++) await ctx.db.insert('wantedRequests', {
        buyerId: ids.buyerId, buyerName: 'Alıcı', brand: 'Aurin', model: 'A4',
        price: 1_000, status: 'closed', createdAt: now + index,
        expiresAt: now + 60_000,
      });
    });
    await expect(buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 1_000 }))
      .rejects.toThrow('en fazla 3');
  });

  test('tek dokunuşla satış parayı ve aracı yalnız bir kez devreder, iki tarafa sonuç bırakır', async () => {
    const { t, buyer, seller, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await seller.mutation(api.wantedRequests.sellNow, { requestId, vehicleGameId: 'wanted-car' });
    await expect(seller.mutation(api.wantedRequests.sellNow, { requestId, vehicleGameId: 'wanted-car' })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.get(ids.buyerId))).toMatchObject({ blockedBalance: 0 });
    const vehicle = await t.run(ctx => ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'wanted-car')).unique());
    expect(vehicle?.ownerId).toBe(ids.buyerId);
    expect((await buyer.query(api.saleCelebrations.pendingTransactions, {})).items.map(row => row.kind)).toContain('purchase');
    expect((await seller.query(api.saleCelebrations.pendingTransactions, {})).items.map(row => row.kind)).toContain('sale');
  });

  test('pazarlık fiyatı onaylanınca kalan bloke serbest kalır; reddedilen teklif satış yapmaz', async () => {
    const { t, buyer, seller, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    const rejected = await seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 650_000 });
    await buyer.mutation(api.wantedRequests.respond, { offerId: rejected, accept: false });
    const accepted = await seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 550_000 });
    await buyer.mutation(api.wantedRequests.respond, { offerId: accepted, accept: true });
    const player = await t.run(ctx => ctx.db.get(ids.buyerId));
    expect(player?.blockedBalance).toBe(0);
    expect(player?.balance).toBeGreaterThanOrEqual(450_000);
  });

  test('bakiyeyi aşan pazarlık reddedilir ve bloke ile araç yerinde kalır', async () => {
    const { t, buyer, seller, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    const offerId = await seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 1_100_000 });
    await expect(buyer.mutation(api.wantedRequests.respond, { offerId, accept: true })).rejects.toThrow('bakiyesi yetersiz');
    expect(await t.run(ctx => ctx.db.get(ids.buyerId))).toMatchObject({ balance: 400_000, blockedBalance: 600_000 });
    const vehicle = await t.run(ctx => ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'wanted-car')).unique());
    expect(vehicle?.ownerId).toBe(ids.sellerId);
  });

  test('süresi biten açık talebin parası otomatik iade edilir', async () => {
    const { t, buyer, ids } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await t.run(ctx => ctx.db.patch(requestId, { expiresAt: Date.now() - 1 }));
    await t.mutation(internal.wantedRequests.expireDue, {});
    expect(await t.run(ctx => ctx.db.get(ids.buyerId))).toMatchObject({ balance: 1_000_000, blockedBalance: 0 });
    expect(await t.run(ctx => ctx.db.get(requestId))).toMatchObject({ status: 'closed', closedReason: 'expired' });
  });

  test('eski kayıttaki hasarlı araç doğrudan satışa ve pazarlığa kapalıdır', async () => {
    const { t, buyer, seller, ids } = await setup();
    await t.run(ctx => ctx.db.insert('vehicleConditions', {
      vehicleGameId: 'wanted-car', enginePercent: 70, transmissionPercent: 90,
      bodyPercent: 50, paintedParts: [], replacedParts: [], damagedParts: ['front_bumper'],
      damageRecord: 1, airbagStatus: 'Sağlam', mileageVerified: true, overallPercent: 70,
    }));
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    await expect(seller.mutation(api.wantedRequests.sellNow, { requestId, vehicleGameId: 'wanted-car' }))
      .rejects.toThrow('Hasarlı araç');
    await expect(seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 600_000 }))
      .rejects.toThrow('Hasarlı araç');
    expect((await t.run(ctx => ctx.db.get(ids.buyerId)))?.blockedBalance).toBe(600_000);
    expect((await t.run(ctx => ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'wanted-car')).unique()))?.ownerId).toBe(ids.sellerId);
  });

  test('kalıcı hesap silme açık alım talebini ve bağlı teklifleri kaldırır', async () => {
    const { t, ids, buyer, seller } = await setup();
    await t.run(ctx => ctx.db.insert('systemMetrics', {
      key: 'global', totalPlayers: 2, totalAdmins: 0, totalGalleries: 0,
      totalVehicles: 1, playerOwnedVehicles: 1, activeListings: 0, systemListings: 0,
      openReports: 0, moneySupply: 2_000_000, transactionsTotal: 0,
      totalTradeVolume: 0, updatedAt: Date.now(),
    }));
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    const offerId = await seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 650_000 });
    const jobId = await t.run(ctx => ctx.db.insert('accountDeletionJobs', {
      userId: ids.buyerUser, playerId: ids.buyerId, status: 'running', phase: 'wantedBuyer',
      createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:wanted-buyer',
    }));
    for (let step = 0; step < 4; step++) await t.mutation(internal.players.processAccountDeletion, { jobId });
    expect(await t.run(ctx => ctx.db.get(requestId))).toBeNull();
    expect(await t.run(ctx => ctx.db.get(offerId))).toBeNull();
    expect((await t.run(ctx => ctx.db.get(ids.buyerId)))?.blockedBalance).toBe(0);
    expect((await t.run(ctx => readSystemMetrics(ctx)))?.moneySupply).toBe(2_000_000);
    expect((await t.query(api.wantedRequests.browse, { paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(0);
  });

  test('kalıcı hesap silme satıcının pazarlık teklifini de kaldırır', async () => {
    const { t, ids, buyer, seller } = await setup();
    const requestId = await buyer.mutation(api.wantedRequests.create, { brand: 'Aurin', model: 'A4', price: 600_000 });
    const offerId = await seller.mutation(api.wantedRequests.propose, { requestId, vehicleGameId: 'wanted-car', price: 650_000 });
    const jobId = await t.run(ctx => ctx.db.insert('accountDeletionJobs', {
      userId: ids.sellerUser, playerId: ids.sellerId, status: 'running', phase: 'wantedSeller',
      createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:wanted-seller',
    }));
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    expect(await t.run(ctx => ctx.db.get(offerId))).toBeNull();
    expect(await t.run(ctx => ctx.db.get(requestId))).not.toBeNull();
  });
});
