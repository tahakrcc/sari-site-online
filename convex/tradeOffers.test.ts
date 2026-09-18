import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import schema from './schema';
import { api, internal } from './_generated/api';
import { tradeFee, tradeVehicleValue } from './tradeOffers';

const modules = import.meta.glob('./**/*.*s');

const playerData = (userId: any, username: string, balance = 1_000_000) => ({
  userId,
  role: 'player' as const,
  displayName: username,
  username,
  city: 'İstanbul',
  balance,
  xp: 0,
  level: 1,
  levelTitle: 'Acemi Satıcı',
  reputationRating: 0,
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
  avatarInitials: username.slice(0, 2).toUpperCase(),
  createdAt: Date.now(),
});

function vehicleData(gameId: string, ownerId: any, ownerName: string, marketValue: number, lastSalePrice: number, scrapHistory = false) {
  const now = Date.now();
  return {
    gameId,
    brand: 'Test', model: gameId.endsWith('1') ? 'Hedef' : 'Takas', trim: 'Standart',
    year: 2024, mileage: 10_000, color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue, lastSalePrice, rarity: 'standard', ownerType: 'player' as const, ownerId, ownerName,
    ownershipHistory: [
      ...(scrapHistory ? [{ id: `scrap-${gameId}`, ownerType: 'system' as const, ownerId: 'system-scrap', ownerName: 'Hurdalık', acquiredAt: now - 20_000, acquiredPrice: 300_000, releasedAt: now - 10_000 }] : []),
      { id: `owner-${gameId}`, ownerType: 'player' as const, ownerId, ownerName, acquiredAt: now - 10_000, acquiredPrice: lastSalePrice },
    ],
    createdAt: now,
  };
}

function listingData(vehicleGameId: string, sellerId: any, sellerName: string) {
  return {
    gameId: 'player-trade-listing', vehicleGameId, title: 'Takaslık araç', brand: 'Test', model: 'Hedef', trim: 'Standart',
    year: 2024, mileage: 10_000, price: 800_000, location: 'İstanbul', sellerType: 'player' as const, sellerId, sellerName,
    sellerRating: 0, status: 'active' as const, fuel: 'Benzin', transmission: 'Otomatik', color: 'white', rarity: 'standard',
    postedAtLabel: 'Bugün', publishedAt: Date.now(),
  };
}

describe('Araç takası', () => {
  test('ilk 100 araç uygun olmasa bile sonraki sayfalardaki takas aracını bulur', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'SayfalıTeklif', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'SayfalıSatıcı'));
      await ctx.db.insert('vehicles', vehicleData('SSO-PAGED-TARGET', recipientId, 'SayfalıSatıcı', 800_000, 700_000));
      await ctx.db.insert('listings', listingData('SSO-PAGED-TARGET', recipientId, 'SayfalıSatıcı'));
      await ctx.db.insert('vehicles', vehicleData('SSO-PAGED-ELIGIBLE', proposerId, 'SayfalıTeklif', 900_000, 850_000));
      for (let index = 0; index < 110; index += 1) {
        await ctx.db.insert('vehicles', {
          ...vehicleData(`SSO-PAGED-ARCHIVED-${index}`, proposerId, 'SayfalıTeklif', 500_000 + index, 450_000),
          deletionArchiveState: 'pool',
          deletionArchivedAt: Date.now(),
        });
      }
      return { proposerUserId };
    });
    const proposer = t.withIdentity({ subject: proposerUserId });
    let cursor: string | null = null;
    const ids: string[] = [];
    do {
      const page: { page: Array<{ id: string }>; isDone: boolean; continueCursor: string } = await proposer.query(
        api.tradeOffers.myEligibleVehiclesPaged,
        { listingGameId: 'player-trade-listing', paginationOpts: { numItems: 20, cursor } },
      );
      ids.push(...page.page.map((vehicle) => vehicle.id));
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor !== null);
    expect(ids).toEqual(['SSO-PAGED-ELIGIBLE']);

    cursor = null;
    const searchedIds: string[] = [];
    do {
      const searched: { page: Array<{ id: string }>; isDone: boolean; continueCursor: string } = await proposer.query(
        api.tradeOffers.myEligibleVehiclesPaged,
        { listingGameId: 'player-trade-listing', query: 'eligible', paginationOpts: { numItems: 20, cursor } },
      );
      searchedIds.push(...searched.page.map((vehicle) => vehicle.id));
      cursor = searched.isDone ? null : searched.continueCursor;
    } while (cursor !== null);
    expect(searchedIds).toEqual(['SSO-PAGED-ELIGIBLE']);
  });

  test('hurdalık geçmişli aracı hurda alım değeriyle takas eder ve iki aracı atomik devreder', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, recipientUserId, proposerId, recipientId, targetId, offeredId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'TeklifVeren', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      const targetId = await ctx.db.insert('vehicles', vehicleData('SSO-TRADE-0001', recipientId, 'İlanSahibi', 800_000, 650_000));
      const offeredId = await ctx.db.insert('vehicles', vehicleData('SSO-TRADE-0002', proposerId, 'TeklifVeren', 1_000_000, 390_000, true));
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: 'SSO-TRADE-0002', enginePercent: 45, transmissionPercent: 50, bodyPercent: 40,
        paintedParts: [], replacedParts: [], damagedParts: ['hood', 'roof'], repairCost: 400_000,
        damageRecord: 500_000, airbagStatus: 'deployed', mileageVerified: true, overallPercent: 45,
      });
      await ctx.db.insert('listings', listingData('SSO-TRADE-0001', recipientId, 'İlanSahibi'));
      return { proposerUserId, recipientUserId, proposerId, recipientId, targetId, offeredId };
    });

    expect(tradeVehicleValue({ marketValue: 1_000_000, lastSalePrice: 390_000, ownershipHistory: [{ id: '1', ownerType: 'system', ownerId: 'system-scrap', ownerName: 'Hurdalık', acquiredAt: 1, acquiredPrice: 300_000 }] }, { damagedParts: ['hood'] })).toMatchObject({ scrapHistory: true, value: 390_000 });
    expect(tradeFee(800_000, 390_000)).toBe(8_000);

    const proposer = t.withIdentity({ subject: proposerUserId });
    const recipient = t.withIdentity({ subject: recipientUserId });
    const offerId = await proposer.mutation(api.tradeOffers.submit, { listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-TRADE-0002', cashAmount: 100_000 });
    const offer = await t.run((ctx) => ctx.db.get(offerId));
    expect(offer).toMatchObject({ offeredVehicleValue: 390_000, offeredVehicleScrapHistory: true, feeEstimate: 8_000, status: 'pending' });
    const legacyOffers = await proposer.query(api.tradeOffers.mine, {});
    expect(legacyOffers).toHaveLength(1);
    expect(legacyOffers[0]?.id).toEqual(offerId);

    await recipient.mutation(api.tradeOffers.respond, { tradeOfferId: offerId, action: 'accept' });
    const result = await t.run(async (ctx) => ({
      proposer: await ctx.db.get(proposerId), recipient: await ctx.db.get(recipientId),
      target: await ctx.db.get(targetId), offered: await ctx.db.get(offeredId),
      listing: await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', 'player-trade-listing')).unique(),
      transactions: await ctx.db.query('transactions').collect(),
      accepted: await ctx.db.get(offerId),
    }));
    expect(result.proposer?.balance).toBe(1_892_000);
    expect(result.recipient?.balance).toBe(1_100_000);
    expect(result.target?.ownerId).toBe(proposerId);
    expect(result.offered?.ownerId).toBe(recipientId);
    expect(result.listing?.status).toBe('closed');
    expect(result.accepted?.status).toBe('accepted');
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions.every((transaction) => transaction.source === 'trade')).toBe(true);
    expect(new Set(result.transactions.map((transaction) => transaction.tradeGroupId)).size).toBe(1);
  });

  test('başarısız tamir görmüş parçalık aracı takasa sokmaz', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'TeklifVeren', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      await ctx.db.insert('vehicles', vehicleData('SSO-PARTS-0001', recipientId, 'İlanSahibi', 800_000, 650_000));
      await ctx.db.insert('vehicles', vehicleData('SSO-PARTS-0002', proposerId, 'TeklifVeren', 1_000_000, 390_000, true));
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: 'SSO-PARTS-0002', enginePercent: 20, transmissionPercent: 20, bodyPercent: 20,
        paintedParts: [], replacedParts: [], damagedParts: ['hood', 'roof'], repairCost: 800_000,
        damageRecord: 900_000, damageVersion: 2, repairAttemptVersion: 2, repairAttemptOutcome: 'failed',
        airbagStatus: 'deployed', mileageVerified: true, overallPercent: 20,
      });
      await ctx.db.insert('listings', listingData('SSO-PARTS-0001', recipientId, 'İlanSahibi'));
      return { proposerUserId };
    });
    const proposer = t.withIdentity({ subject: proposerUserId });
    await expect(proposer.mutation(api.tradeOffers.submit, { listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-PARTS-0002', cashAmount: 0 }))
      .rejects.toThrow('parçalık araç takasa konamaz');
  });

  test('expireDue: süresi dolan aktif teklifi kapatır ve sunulan aracın uygunluğunu tazeler', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, offeredId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'SüreliTeklif', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      await ctx.db.insert('vehicles', vehicleData('SSO-EXP-0001', recipientId, 'İlanSahibi', 800_000, 650_000));
      const offeredId = await ctx.db.insert('vehicles', vehicleData('SSO-EXP-0002', proposerId, 'SüreliTeklif', 900_000, 850_000));
      await ctx.db.insert('listings', listingData('SSO-EXP-0001', recipientId, 'İlanSahibi'));
      return { proposerUserId, offeredId };
    });

    const proposer = t.withIdentity({ subject: proposerUserId });
    const offerId = await proposer.mutation(api.tradeOffers.submit, { listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-EXP-0002', cashAmount: 0 });

    // Teklif verilince sunulan araç 'trade_offer' ile kilitlenir (uygunluk özeti güncel).
    const beforeSweep = await t.run((ctx) => ctx.db.get(offeredId));
    expect(beforeSweep?.availability?.activeTradeOfferId).toBe(offerId);

    // Süreyi geçmişe çek; cron kimse dokunmasa bile teklifi kapatmalı.
    await t.run((ctx) => ctx.db.patch(offerId, { expiresAt: Date.now() - 1_000 }));
    const result = await t.mutation(internal.tradeOffers.expireDue, {});
    expect(result.expired).toBe(1);
    expect(result.isDone).toBe(true);

    const afterOffer = await t.run((ctx) => ctx.db.get(offerId));
    expect(afterOffer?.status).toBe('expired');
    // Uygunluk özeti temizlendi → araç yeniden 'eligible' (aday/garaj sorguları reaktif).
    const afterVehicle = await t.run((ctx) => ctx.db.get(offeredId));
    expect(afterVehicle?.availability?.activeTradeOfferId).toBeUndefined();
  });
});
