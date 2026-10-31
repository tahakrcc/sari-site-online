import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import schema from './schema';
import { vehicleSearchText } from './lib/metrics';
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
    searchText: vehicleSearchText({ gameId, brand: 'Test', model: gameId.endsWith('1') ? 'Hedef' : 'Takas', trim: 'Standart', year: 2024 }),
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
  test('ilan sahibi karşı takası geri çekince ilk teklif yeniden bekler ve eski karşı teklif kabul edilemez', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, recipientUserId, proposerId, recipientId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'TeklifVeren', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      await ctx.db.insert('vehicles', vehicleData('SSO-WITHDRAW-TARGET', recipientId, 'İlanSahibi', 800_000, 700_000));
      await ctx.db.insert('vehicles', vehicleData('SSO-WITHDRAW-OFFERED', proposerId, 'TeklifVeren', 900_000, 800_000));
      await ctx.db.insert('listings', listingData('SSO-WITHDRAW-TARGET', recipientId, 'İlanSahibi'));
      return { proposerUserId, recipientUserId, proposerId, recipientId };
    });
    const proposer = t.withIdentity({ subject: proposerUserId });
    const recipient = t.withIdentity({ subject: recipientUserId });
    const tradeOfferId = await proposer.mutation(api.tradeOffers.submit, {
      listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-WITHDRAW-OFFERED', cashAmount: 20_000,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(proposerId, { avatarStyle: 'classic', profileFrame: 'gold', equippedBadgeId: 'first-sale' });
      await ctx.db.patch(recipientId, { avatarStyle: 'sport', profileFrame: 'silver', equippedBadgeId: 'first-purchase' });
    });
    expect(await recipient.query(api.tradeOffers.byId, { tradeOfferId })).toMatchObject({
      otherAvatar: 'classic', otherFrame: 'gold', otherBadge: 'first-sale',
    });
    expect(await proposer.query(api.tradeOffers.byId, { tradeOfferId })).toMatchObject({
      otherAvatar: 'sport', otherFrame: 'silver', otherBadge: 'first-purchase',
    });
    await recipient.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'counter', counterCashAmount: 35_000 });
    await expect(proposer.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'withdraw_counter' }))
      .rejects.toThrow('Yalnızca ilan sahibi');
    await recipient.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'withdraw_counter' });
    const state = await t.run(async (ctx) => ({
      offer: await ctx.db.get(tradeOfferId),
      transactions: await ctx.db.query('transactions').collect(),
      proposer: await ctx.db.get(proposerId),
      recipient: await ctx.db.get(recipientId),
      notice: await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', proposerId)).order('desc').first(),
    }));
    expect(state.offer).toMatchObject({ status: 'pending', cashAmount: 20_000 });
    expect(state.offer?.counterCashAmount).toBeUndefined();
    expect(state.offer?.events[state.offer.events.length - 1]?.type).toBe('counter_withdrawn');
    expect(state.transactions).toHaveLength(0);
    expect(state.proposer?.balance).toBe(2_000_000);
    expect(state.recipient?.balance).toBe(1_000_000);
    expect(state.notice?.type).toBe('trade_counter_withdrawn');
    await expect(proposer.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'accept_counter' }))
      .rejects.toThrow('Bu takası kabul etme yetkiniz yok');
    await expect(recipient.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'withdraw_counter' }))
      .rejects.toThrow('bekleyen karşı teklifini');
    await recipient.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'counter', counterCashAmount: 40_000 });
    expect(await t.run((ctx) => ctx.db.get(tradeOfferId))).toMatchObject({ status: 'countered', counterCashAmount: 40_000 });
  });

  test('100 teklif sınırında canlı teklif görünür, tekrar gönderilemez ve bildirim doğru takası açar', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, recipientUserId, proposerId, recipientId, dummyId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const dummyUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'TeklifVeren', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      const dummyId = await ctx.db.insert('players', playerData(dummyUserId, 'DiğerTeklif'));
      await ctx.db.insert('vehicles', vehicleData('SSO-LIMIT-TARGET', recipientId, 'İlanSahibi', 800_000, 700_000));
      await ctx.db.insert('vehicles', vehicleData('SSO-LIMIT-OFFERED-1', proposerId, 'TeklifVeren', 900_000, 800_000));
      await ctx.db.insert('vehicles', vehicleData('SSO-LIMIT-OFFERED-2', proposerId, 'TeklifVeren', 950_000, 850_000));
      await ctx.db.insert('listings', listingData('SSO-LIMIT-TARGET', recipientId, 'İlanSahibi'));
      return { proposerUserId, recipientUserId, proposerId, recipientId, dummyId };
    });
    const insertDummyOffers = (count: number, offset: number) => t.run(async (ctx) => {
      const now = Date.now();
      for (let index = offset; index < offset + count; index += 1) {
        await ctx.db.insert('tradeOffers', {
          listingGameId: 'player-trade-listing', targetVehicleGameId: 'SSO-LIMIT-TARGET',
          offeredVehicleGameId: `SSO-DUMMY-${index}`, proposerId: dummyId, proposerName: 'DiğerTeklif',
          recipientId, recipientName: 'İlanSahibi', targetVehicleTitle: 'Test Hedef',
          offeredVehicleTitle: 'Test Takas', targetVehicleValue: 800_000, offeredVehicleValue: 900_000,
          offeredVehicleScrapHistory: false, cashAmount: 0, feeEstimate: 9_000, status: 'pending',
          events: [], expiresAt: now + 60_000, createdAt: now, updatedAt: now,
        });
      }
    });
    await insertDummyOffers(100, 0);
    const proposer = t.withIdentity({ subject: proposerUserId });
    const recipient = t.withIdentity({ subject: recipientUserId });
    const tradeOfferId = await proposer.mutation(api.tradeOffers.submit, {
      listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-LIMIT-OFFERED-1', cashAmount: 0,
    });
    await expect(proposer.mutation(api.tradeOffers.submit, {
      listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-LIMIT-OFFERED-2', cashAmount: 0,
    })).rejects.toThrow('zaten aktif takas teklifiniz');
    const incomingPath = `/trade/player-trade-listing?tradeOfferId=${tradeOfferId}`;
    const incomingNotice = await t.run((ctx) => ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', recipientId)).first());
    expect(incomingNotice?.targetPath).toBe(incomingPath);

    await insertDummyOffers(100, 100);
    const forListing = await proposer.query(api.tradeOffers.forListing, { listingGameId: 'player-trade-listing' });
    expect(forListing.some((offer) => offer.id === tradeOfferId)).toBe(true);
    await recipient.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'counter', counterCashAmount: 10_000 });
    const counterNotice = await t.run((ctx) => ctx.db.query('notifications')
      .withIndex('by_player', (q) => q.eq('playerId', proposerId)).first());
    expect(counterNotice?.targetPath).toBe(incomingPath);
  });

  test('kimlikle erişim yalnız görünür katılımcıya açık; gizleme ve engel geçerli', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, recipientUserId, proposerId, recipientId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'TeklifVeren', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      await ctx.db.insert('vehicles', vehicleData('SSO-BYID-TARGET', recipientId, 'İlanSahibi', 800_000, 700_000));
      await ctx.db.insert('vehicles', vehicleData('SSO-BYID-OFFERED', proposerId, 'TeklifVeren', 900_000, 800_000));
      await ctx.db.insert('listings', listingData('SSO-BYID-TARGET', recipientId, 'İlanSahibi'));
      return { proposerUserId, recipientUserId, proposerId, recipientId };
    });
    const proposer = t.withIdentity({ subject: proposerUserId });
    const recipient = t.withIdentity({ subject: recipientUserId });
    const tradeOfferId = await proposer.mutation(api.tradeOffers.submit, {
      listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-BYID-OFFERED', cashAmount: 0,
    });
    const strangerUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    expect((await proposer.query(api.tradeOffers.byId, { tradeOfferId }))?.id).toBe(tradeOfferId);
    expect((await recipient.query(api.tradeOffers.byId, { tradeOfferId }))?.id).toBe(tradeOfferId);
    expect(await t.withIdentity({ subject: strangerUserId }).query(api.tradeOffers.byId, { tradeOfferId })).toBeNull();
    await t.run((ctx) => ctx.db.insert('playerBlocks', { blockerId: recipientId, blockedId: proposerId, createdAt: Date.now() }));
    expect(await proposer.query(api.tradeOffers.byId, { tradeOfferId })).toBeNull();
    expect(await recipient.query(api.tradeOffers.byId, { tradeOfferId })).toBeNull();
    await t.run(async (ctx) => {
      const block = await ctx.db.query('playerBlocks').first();
      if (block) await ctx.db.delete(block._id);
      await ctx.db.patch(tradeOfferId, { status: 'rejected', hiddenForIds: [proposerId] });
    });
    expect(await proposer.query(api.tradeOffers.byId, { tradeOfferId })).toBeNull();
    expect((await recipient.query(api.tradeOffers.byId, { tradeOfferId }))?.id).toBe(tradeOfferId);
  });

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

  test('büyük garajda indeksli arama ve değer sırası sayfalar boyunca doğru ve oyuncuya özeldir', async () => {
    const t = convexTest(schema, modules);
    const { user, seller } = await t.run(async ctx => {
      const user = await ctx.db.insert('users', {});
      const other = await ctx.db.insert('users', {});
      const own = await ctx.db.insert('players', playerData(user, 'BüyükGaraj'));
      const seller = await ctx.db.insert('players', playerData(other, 'Satıcı'));
      await ctx.db.insert('vehicles', vehicleData('TARGET', seller, 'Satıcı', 800_000, 700_000));
      await ctx.db.insert('listings', listingData('TARGET', seller, 'Satıcı'));
      for (let i = 0; i < 125; i++) {
        // Deliberately unrelated insertion/value order; repeated values exercise cursor ties.
        const value = 100_000 + ((i * 37) % 125 >> 1) * 1000;
        await ctx.db.insert('vehicles', { ...vehicleData(`GARAGE-${i}`, own, 'BüyükGaraj', value, 1, true),
          availabilityVersion: 1, availability: { hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: true, updatedAt: 1 } });
      }
      await ctx.db.insert('vehicles', { ...vehicleData('RARE-MATCH', own, 'BüyükGaraj', 999_999, 1),
        brand: 'Şırnak', searchText: vehicleSearchText({ brand: 'Şırnak', model: 'MT-07', trim: 'Standart', year: 2024, gameId: 'RARE-MATCH' }) });
      for (let i = 0; i < 1000; i++) {
        await ctx.db.insert('vehicles', { ...vehicleData(`ARCHIVED-${i}`, own, 'BüyükGaraj', 2_000_000, 1), deletionArchiveState: 'pool' });
      }
      await ctx.db.insert('vehicles', { ...vehicleData('OTHER-RARE', seller, 'Satıcı', 3_000_000, 1), searchText: 'sirnak mt07' });
      return { user, seller };
    });
    const client = t.withIdentity({ subject: user });
    const args = { listingGameId: 'player-trade-listing', paginationOpts: { numItems: 24, cursor: null } };
    const searched = await client.query(api.tradeOffers.myEligibleVehiclesPaged, { ...args, query: 'Şırnak MT07', sort: 'valueLow' });
    expect(searched.page.map(v => v.id)).toEqual(['RARE-MATCH']);
    expect(searched.isDone).toBe(true);
    for (const sort of ['valueLow', 'valueHigh'] as const) {
      const values: number[] = [];
      const ids: string[] = [];
      let cursor: string | null = null;
      let count = 0;
      do {
        const result: { page: Array<{ id: string; tradeValue: number }>; isDone: boolean; continueCursor: string } = await client.query(api.tradeOffers.myEligibleVehiclesPaged, { ...args, sort, paginationOpts: { numItems: 24, cursor } });
        expect(result.page.length).toBeLessThanOrEqual(24);
        values.push(...result.page.map(v => v.tradeValue));
        ids.push(...result.page.map(v => v.id));
        cursor = result.isDone ? null : result.continueCursor;
        expect(++count).toBeLessThan(8);
      } while (cursor);
      expect(ids).toHaveLength(126);
      expect(new Set(ids).size).toBe(126);
      expect(values).toEqual([...values].sort((a, b) => sort === 'valueLow' ? a - b : b - a));
      expect(values.every(v => v >= 100_000)).toBe(true); // repaired scrap uses market, not lastSalePrice=1
    }
    expect((await t.query(api.tradeOffers.myEligibleVehiclesPaged, args)).page).toEqual([]);
    await t.run(async ctx => {
      const car = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'RARE-MATCH')).unique();
      await ctx.db.patch(car!._id, { ownerId: seller });
    });
    expect((await client.query(api.tradeOffers.myEligibleVehiclesPaged, { ...args, query: 'sirnak' })).page).toEqual([]);
    // Index reflects changes immediately without derived-value backfill.
    await t.run(async ctx => {
      const car = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'GARAGE-0')).unique();
      await ctx.db.patch(car!._id, { marketValue: 9_000_000 });
    });
    expect((await client.query(api.tradeOffers.myEligibleVehiclesPaged, { ...args, sort: 'valueHigh' })).page[0].id).toBe('GARAGE-0');
  });

  test('uygun olmayan ilk sayfa daha fazla yüklenebilir kalır ve hasarlı araçları sıralamaya katmaz', async () => {
    const t = convexTest(schema, modules);
    const user = await t.run(async ctx => {
      const user = await ctx.db.insert('users', {});
      const other = await ctx.db.insert('users', {});
      const own = await ctx.db.insert('players', playerData(user, 'Garaj'));
      const seller = await ctx.db.insert('players', playerData(other, 'Satıcı'));
      await ctx.db.insert('vehicles', vehicleData('TARGET', seller, 'Satıcı', 800_000, 700_000));
      await ctx.db.insert('listings', listingData('TARGET', seller, 'Satıcı'));
      await ctx.db.insert('vehicles', vehicleData('ELIGIBLE', own, 'Garaj', 100_000, 1));
      for (let i = 0; i < 24; i++) await ctx.db.insert('vehicles', {
        ...vehicleData(`DAMAGED-${i}`, own, 'Garaj', 900_000, 1, true), availabilityVersion: 1,
        availability: { hasUnrepairedDamage: true, partsOnly: false, hasScrapHistory: true, updatedAt: 1 },
      });
      return user;
    });
    const client = t.withIdentity({ subject: user });
    const args = { listingGameId: 'player-trade-listing', sort: 'valueHigh' as const, paginationOpts: { numItems: 24, cursor: null } };
    const first = await client.query(api.tradeOffers.myEligibleVehiclesPaged, args);
    expect(first.page).toEqual([]); expect(first.isDone).toBe(false);
    const next = await client.query(api.tradeOffers.myEligibleVehiclesPaged, { ...args, paginationOpts: { numItems: 24, cursor: first.continueCursor } });
    expect(next.page.map(v => v.id)).toEqual(['ELIGIBLE']); expect(next.isDone).toBe(true);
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
    await expect(proposer.mutation(api.tradeOffers.hideResolved, { tradeOfferId: offerId })).rejects.toThrow('Devam eden takas');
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
    expect(result.transactions.every((transaction) => transaction.tradeCashPayerId === proposerId)).toBe(true);
    expect(new Set(result.transactions.map((transaction) => transaction.tradeGroupId)).size).toBe(1);
    expect(result.transactions).toEqual(expect.arrayContaining([
      expect.objectContaining({ vehicleGameId: 'SSO-TRADE-0001', exchangedVehicleGameId: 'SSO-TRADE-0002', exchangedVehicleTitle: 'Test Takas Standart' }),
      expect.objectContaining({ vehicleGameId: 'SSO-TRADE-0002', exchangedVehicleGameId: 'SSO-TRADE-0001', exchangedVehicleTitle: 'Test Hedef Standart' }),
    ]));
    // Eski sürümdeki kayıtlar karşı araç başlığını saklamıyordu; eş kayıttan geri okunmalı.
    await t.run(async (ctx) => {
      for (const transaction of result.transactions) {
        await ctx.db.patch(transaction._id, { exchangedVehicleTitle: undefined, exchangedVehiclePhotoStorageId: undefined });
      }
    });
    const oldTradeHistory = await proposer.query(api.transactions.mineAsBuyerPaged, { paginationOpts: { numItems: 10, cursor: null } });
    expect(oldTradeHistory.page.find((transaction) => transaction.vehicleGameId === 'SSO-TRADE-0001')?.exchangedVehicleTitle).toBe('Test Takas Standart');
    await proposer.mutation(api.tradeOffers.hideResolved, { tradeOfferId: offerId });
    const args = { paginationOpts: { numItems: 10, cursor: null } };
    expect((await proposer.query(api.tradeOffers.mineAsProposerPaged, args)).page).toHaveLength(0);
    expect((await recipient.query(api.tradeOffers.mineAsRecipientPaged, args)).page.map((trade) => trade.id)).toContain(offerId);
    expect((await proposer.query(api.tradeOffers.mine, {}))).toHaveLength(0);
    expect((await proposer.query(api.tradeOffers.forListing, { listingGameId: 'player-trade-listing' })).map((trade) => trade.id)).not.toContain(offerId);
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
    expect(afterOffer?.events.filter((event) => event.type === 'expired')).toHaveLength(1);
    expect((await t.mutation(internal.tradeOffers.expireDue, {})).expired).toBe(0);
    // Uygunluk özeti temizlendi → araç yeniden 'eligible' (aday/garaj sorguları reaktif).
    const afterVehicle = await t.run((ctx) => ctx.db.get(offeredId));
    expect(afterVehicle?.availability?.activeTradeOfferId).toBeUndefined();
  });

  test('süresi dolmuş takasa yanıt, kapanışı kalıcı ve tekrarlandığında idempotent yapar', async () => {
    const t = convexTest(schema, modules);
    const { proposerUserId, recipientId, offeredId } = await t.run(async (ctx) => {
      const proposerUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const proposerId = await ctx.db.insert('players', playerData(proposerUserId, 'SüreliTeklif', 2_000_000));
      const recipientId = await ctx.db.insert('players', playerData(recipientUserId, 'İlanSahibi'));
      await ctx.db.insert('vehicles', vehicleData('SSO-RESP-EXP-1', recipientId, 'İlanSahibi', 800_000, 650_000));
      const offeredId = await ctx.db.insert('vehicles', vehicleData('SSO-RESP-EXP-2', proposerId, 'SüreliTeklif', 900_000, 850_000));
      await ctx.db.insert('listings', listingData('SSO-RESP-EXP-1', recipientId, 'İlanSahibi'));
      return { proposerUserId, recipientId, offeredId };
    });
    const proposer = t.withIdentity({ subject: proposerUserId });
    const tradeOfferId = await proposer.mutation(api.tradeOffers.submit, {
      listingGameId: 'player-trade-listing', offeredVehicleGameId: 'SSO-RESP-EXP-2', cashAmount: 0,
    });
    await t.run((ctx) => ctx.db.patch(tradeOfferId, { expiresAt: Date.now() - 1_000 }));

    expect(await proposer.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'cancel' })).toEqual({ outcome: 'expired' });
    const first = await t.run(async (ctx) => ({
      offer: await ctx.db.get(tradeOfferId),
      vehicle: await ctx.db.get(offeredId),
      summary: await ctx.db.query('playerMessageCenterSummaries').withIndex('by_playerId', (q) => q.eq('playerId', recipientId)).unique(),
    }));
    expect(first.offer?.status).toBe('expired');
    expect(first.offer?.events.filter((event) => event.type === 'expired')).toHaveLength(1);
    expect(first.vehicle?.availability?.activeTradeOfferId).toBeUndefined();
    expect(first.summary?.awaitingTrades).toBe(0);

    expect(await proposer.mutation(api.tradeOffers.respond, { tradeOfferId, action: 'cancel' })).toEqual({ outcome: 'expired' });
    expect((await t.mutation(internal.tradeOffers.expireDue, {})).expired).toBe(0);
    const second = await t.run((ctx) => ctx.db.get(tradeOfferId));
    expect(second?.events.filter((event) => event.type === 'expired')).toHaveLength(1);
  });
});
