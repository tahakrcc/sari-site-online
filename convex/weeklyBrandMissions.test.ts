/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';
import { changeTkBalance, personalizedBrands, playerMissionBrands, recordWeeklyBrandPurchase, targetFor, weekBrandChanges } from './lib/weeklyBrandCore';
import type { Doc, Id } from './_generated/dataModel';
import { calendarWeekWindow } from './lib/calendar';
import { api } from './_generated/api';
import { assertVehicleAvailable } from './lib/vehicleAvailability';

describe('TK Jetonu haftalık marka avı', () => {
  it('aynı hafta oyuncuya sabit, oyuncular arasında farklı ve dört ayrı marka atar', () => {
    const pool = Array.from({ length: 20 }, (_, index) => ({ brand: `Marka${index}`, available: 30 - index }));
    const week = { weekKey: 202643, brands: pool.slice(0, 4).map(item => item.brand),
      availableAtStart: pool.slice(0, 4).map(item => item.available), candidatePool: pool } as Doc<'weeklyBrandWeeks'>;
    const variants = new Set<string>();
    for (let index = 0; index < 100; index += 1) {
      const playerId = `player-${index}` as Id<'players'>;
      const assignment = personalizedBrands(week, playerId)!;
      expect(assignment).toEqual(personalizedBrands(week, playerId));
      expect(new Set(assignment.brands).size).toBe(4);
      assignment.brands.forEach((brand, slot) => {
        expect(assignment.availableAtStart[slot]).toBe(pool.find(item => item.brand === brand)?.available);
      });
      variants.add(assignment.brands.join('|'));
    }
    expect(variants.size).toBeGreaterThan(10);
    expect(playerMissionBrands(week, null)).toEqual(week.brands);
  });
  it('oyuncu yalnızca kendi markalarının ödülünü alabilir; eski atama korunur', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { weekKey } = calendarWeekWindow(now);
    const { userId, playerId } = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'personal-brand@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'personal_brand', avatarInitials: 'OY', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const pool = Array.from({ length: 12 }, (_, index) => ({ brand: `Marka${index}`, available: 20 - index }));
      await ctx.db.insert('weeklyBrandWeeks', { weekKey, brands: pool.slice(0, 4).map(item => item.brand),
        availableAtStart: pool.slice(0, 4).map(item => item.available), candidatePool: pool, createdAt: now });
      return { userId, playerId };
    });
    const player = t.withIdentity({ subject: userId });
    await player.mutation(api.weeklyBrandMissions.ensureCurrentWeek, {});
    const first = await player.query(api.weeklyBrandMissions.status, { refreshKey: now });
    expect(first?.missions).toHaveLength(4);
    const assigned = first!.missions.map(mission => mission.brand);
    await player.mutation(api.weeklyBrandMissions.ensureCurrentWeek, {});
    expect((await player.query(api.weeklyBrandMissions.status, { refreshKey: now }))?.missions.map(mission => mission.brand)).toEqual(assigned);
    await t.run(async ctx => {
      const row = await ctx.db.query('weeklyBrandPlayers').withIndex('by_player_week', q => q.eq('playerId', playerId).eq('weekKey', weekKey)).unique();
      expect(row?.missionBrands).toEqual(assigned);
      const unassigned = Array.from({ length: 12 }, (_, index) => `Marka${index}`).find(brand => !assigned.includes(brand))!;
      const transactionId = await ctx.db.insert('transactions', {
        listingGameId: 'unassigned-listing', vehicleGameId: 'unassigned-car', buyerType: 'player', buyerId: playerId,
        buyerName: 'Oyuncu', sellerType: 'system', sellerId: 'system', sellerName: 'Sistem',
        price: 100_000, source: 'listing', completedAt: now,
      });
      await recordWeeklyBrandPurchase(ctx, { transactionId, buyerId: playerId, buyerType: 'player', sellerType: 'system',
        vehicleGameId: 'unassigned-car', brand: unassigned, rarity: 'standard', source: 'listing', completedAt: now });
      expect(await ctx.db.query('weeklyBrandPurchases').withIndex('by_player_week_brand', q => q.eq('playerId', playerId).eq('weekKey', weekKey).eq('brand', unassigned)).take(1)).toHaveLength(0);
    });
    const unassigned = Array.from({ length: 12 }, (_, index) => `Marka${index}`).find(brand => !assigned.includes(brand))!;
    await expect(player.mutation(api.weeklyBrandMissions.claim, { brand: unassigned })).rejects.toThrow('senin bu haftaki görevinde yok');
  });
  it('marka geçmişi sınırı aşılırsa eksik geçmişle ödül hesaplamaz', async () => {
    const t = convexTest(schema, modules);
    const weekKey = calendarWeekWindow(Date.now()).weekKey;
    await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'brand-change-limit@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'owner', displayName: 'Yönetici', username: 'brand_change_limit', avatarInitials: 'YK', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      for (let index = 0; index < 101; index++) {
        await ctx.db.insert('weeklyBrandChanges', { weekKey, oldBrand: `Eski${index}`, newBrand: `Yeni${index}`,
          oldAvailable: 1, newAvailable: 2, reason: 'Test değişikliği', changedBy: playerId,
          changedByName: 'Yönetici', changedAt: index });
      }
    });
    await expect(t.run(ctx => weekBrandChanges(ctx, weekKey))).rejects.toThrow('geçmişi sınırı');
  });
  it('mührü tek yönlü ve atomik olarak 20 TK Jetonuna çevirir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { userId, playerId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'seal-exchange@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'seal_exchange', avatarInitials: 'OY', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 5, seals: 2, updatedAt: now });
      return { userId, playerId };
    });
    const player = t.withIdentity({ subject: userId });
    await expect(player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 0 })).rejects.toThrow('Geçerli bir mühür sayısı');
    await expect(player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 1.5 })).rejects.toThrow('Geçerli bir mühür sayısı');
    await expect(player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 3 })).rejects.toThrow('Yeterli mühür bulunamadı');
    expect(await player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 1 })).toEqual({ balance: 25, seals: 1, tokens: 20 });
    expect(await player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 1 })).toEqual({ balance: 45, seals: 0, tokens: 20 });
    await expect(player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 1 })).rejects.toThrow('Yeterli mühür bulunamadı');
    await t.run(async ctx => {
      const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', playerId)).unique();
      const ledger = await ctx.db.query('tkLedger').withIndex('by_player_createdAt', q => q.eq('playerId', playerId)).collect();
      expect(wallet).toMatchObject({ balance: 45, seals: 0 });
      expect(ledger.map(row => row.kind)).toEqual(['seal_exchange', 'seal_exchange']);
      expect(ledger.map(row => row.amount)).toEqual([20, 20]);
    });
  });
  it('seçilen mühür sayısını tek işlemde çevirir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'seal-batch@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'seal_batch', avatarInitials: 'OY', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 5, seals: 4, updatedAt: now });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    expect(await player.mutation(api.weeklyBrandMissions.exchangeSeal, { count: 3 })).toEqual({ balance: 65, seals: 1, tokens: 60 });
    await t.run(async ctx => {
      const ledger = await ctx.db.query('tkLedger').collect();
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({ kind: 'seal_exchange', amount: 60, balanceAfter: 65 });
    });
  });
  it('yönetici ekranından açıldığında ortak haftalık marka tanımını hazırlar', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      for (const [brand, count] of [['Fiot', 8], ['Suzuko', 7], ['Reno', 6], ['Merco', 5]] as const) {
        await ctx.db.insert('marketBrandAggregations', { brand, count, updatedAt: now });
      }
      const userId = await ctx.db.insert('users', { email: 'brand-hunt-admin@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'owner', displayName: 'Yönetici', username: 'admin_tk', avatarInitials: 'TK', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('transactions', {
        listingGameId: 'admin-bmv-listing', vehicleGameId: 'admin-bmv-car', vehicleBrand: 'Fiot',
        buyerType: 'player', buyerId: playerId, buyerName: 'Yönetici',
        sellerType: 'system', sellerId: 'system', sellerName: 'Sistem',
        price: 200_000, source: 'listing', completedAt: now,
      });
      return userId;
    });
    const admin = t.withIdentity({ subject: userId });
    expect(await admin.mutation(api.weeklyBrandMissions.ensureCurrentWeek, {})).toEqual({ available: true, retroTokens: 0 });
    const status = await admin.query(api.weeklyBrandMissions.status, { refreshKey: now });
    expect(status).toMatchObject({ enabled: true, available: true });
    expect(status?.missions).toHaveLength(4);
    expect(status?.missions.find(mission => mission.brand === 'Fiot')?.progress).toBe(1);
    expect(await admin.mutation(api.weeklyBrandMissions.ensureCurrentWeek, {})).toEqual({ available: true, retroTokens: 0 });
    expect((await admin.query(api.weeklyBrandMissions.status, { refreshKey: now }))?.missions.find(mission => mission.brand === 'Fiot')?.progress).toBe(1);
    expect((await admin.mutation(api.weeklyBrandMissions.claim, { brand: 'Fiot' })).tokens).toBeGreaterThan(0);
  });

  it('değiştirilen markada daha önce alınan ödülü korur ve ikinci ödemeyi engeller', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { weekKey } = calendarWeekWindow(now);
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'replaced-brand@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'replaced_brand', avatarInitials: 'OY', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('weeklyBrandWeeks', { weekKey, brands: ['Suzuko', 'Reno', 'Merco', 'Fiot'], availableAtStart: [4, 4, 4, 4], createdAt: now });
      await ctx.db.insert('weeklyBrandPlayers', { playerId, weekKey, tier: 'starter', claimedBrands: ['Tovas'], bonusClaimed: false, updatedAt: now });
      await ctx.db.insert('weeklyBrandChanges', { weekKey, oldBrand: 'Tovas', newBrand: 'Suzuko', oldAvailable: 0, newAvailable: 4,
        reason: 'Aktif ilan kalmadı', changedBy: playerId, changedByName: 'Admin', changedAt: now });
      await ctx.db.insert('tkWallets', { playerId, balance: 5, seals: 0, updatedAt: now });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    const status = await player.query(api.weeklyBrandMissions.status, { refreshKey: now });
    expect(status?.missions.find(mission => mission.brand === 'Suzuko')?.claimed).toBe(true);
    await expect(player.mutation(api.weeklyBrandMissions.claim, { brand: 'Suzuko' })).rejects.toThrow('zaten alındı');
  });
  it('yeni oyuncu hedefini arzla sınırlar ve aynı araç alımını iki kez saymaz', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { weekKey } = calendarWeekWindow(now);
    await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'brand-hunt@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'brand_hunt_player', avatarInitials: 'OY', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const weekId = await ctx.db.insert('weeklyBrandWeeks', {
        weekKey, brands: ['Fiot', 'Suzuko', 'Reno', 'Merco'], availableAtStart: [2, 3, 4, 10], createdAt: now,
      });
      const week = (await ctx.db.get(weekId))!;
      expect(targetFor(week, 'expert', 0)).toBe(1);
      expect(targetFor(week, 'starter', 3)).toBe(2);
      const transactionId = await ctx.db.insert('transactions', {
        listingGameId: 'brand-listing-1',
        vehicleGameId: 'brand-car-1', buyerType: 'player', buyerId: playerId, buyerName: 'Oyuncu',
        sellerType: 'system', sellerId: 'system', sellerName: 'Sistem', price: 200_000, source: 'listing', completedAt: now,
      });
      const purchase = { transactionId, buyerId: playerId, buyerType: 'player' as const, sellerType: 'system' as const,
        vehicleGameId: 'brand-car-1', brand: 'Fiot', rarity: 'standard', source: 'listing', completedAt: now };
      await recordWeeklyBrandPurchase(ctx, purchase);
      await recordWeeklyBrandPurchase(ctx, purchase);
      const rows = await ctx.db.query('weeklyBrandPurchases').withIndex('by_player_week_brand', q => q.eq('playerId', playerId).eq('weekKey', weekKey).eq('brand', 'Fiot')).collect();
      expect(rows).toHaveLength(1);
      const first = await changeTkBalance(ctx, { playerId, eventKey: 'test:mission', kind: 'mission', amount: 5, now });
      const repeat = await changeTkBalance(ctx, { playerId, eventKey: 'test:mission', kind: 'mission', amount: 5, now });
      expect(first).toBe(5);
      expect(repeat).toBeNull();
      const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', playerId)).unique();
      expect(wallet?.balance).toBe(5);
    });
  });
  it('jeton aracını yalnızca bir kez ve bakiyeyi düşürerek devreder', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'tk-buyer@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Alıcı', username: 'tk_buyer', avatarInitials: 'AL', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 20, seals: 1, updatedAt: now });
      await ctx.db.insert('vehicles', {
        gameId: 'TK-TEST-1', brand: 'Fiot', model: 'Pando', trim: 'Koleksiyon', year: 2020, mileage: 0,
        color: 'red', colorName: 'Kırmızı', fuel: 'Benzin', transmission: 'Manuel', marketValue: 100_000,
        lastSalePrice: 0, rarity: 'unique', tkTokenPrice: 15, tkRequiredSeals: 1, tkTokenListed: true,
        ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem', ownershipHistory: [], createdAt: now,
      });
      return userId;
    });
    const buyer = t.withIdentity({ subject: userId });
    const result = await buyer.mutation(api.tkShop.buy, { vehicleGameId: 'TK-TEST-1' });
    expect(result.balance).toBe(5);
    await expect(buyer.mutation(api.tkShop.buy, { vehicleGameId: 'TK-TEST-1' })).rejects.toThrow('artık satışta değil');
    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'TK-TEST-1')).unique();
      expect(vehicle?.ownerType).toBe('player');
      expect(vehicle?.tkTokenListed).toBe(false);
      const ledger = await ctx.db.query('tkLedger').withIndex('by_eventKey', q => q.eq('eventKey', 'tk:buy:TK-TEST-1')).unique();
      expect(ledger?.amount).toBe(-15);
      const stats = await ctx.db.query('tkShopStats').withIndex('by_key', q => q.eq('key', 'tk-shop')).unique();
      expect(stats).toMatchObject({ sales: 1, spentTokens: 15 });
      await expect(assertVehicleAvailable(ctx, 'TK-TEST-1')).rejects.toThrow('satılamaz veya takas edilemez');
    });
  });
  it('üç farklı marka ödülünde bonusu ve mührü yalnızca bir kez verir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { weekKey } = calendarWeekWindow(now);
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'three-brands@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Alıcı', username: 'three_brands', avatarInitials: 'AL', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('weeklyBrandWeeks', { weekKey, brands: ['Fiot', 'Suzuko', 'Reno', 'Merco'], availableAtStart: [2, 2, 2, 4], createdAt: now });
      await ctx.db.insert('weeklyBrandPlayers', { playerId, weekKey, tier: 'starter', claimedBrands: [], bonusClaimed: false, updatedAt: now });
      for (const brand of ['Fiot', 'Suzuko', 'Reno']) {
        const transactionId = await ctx.db.insert('transactions', {
          listingGameId: `${brand}-listing`, vehicleGameId: `${brand}-vehicle`, buyerType: 'player', buyerId: playerId,
          buyerName: 'Alıcı', sellerType: 'system', sellerId: 'system', sellerName: 'Sistem',
          price: 200_000, source: 'listing', completedAt: now,
        });
        await ctx.db.insert('weeklyBrandPurchases', { playerId, weekKey, brand, vehicleGameId: `${brand}-vehicle`, transactionId, completedAt: now });
      }
      return userId;
    });
    const buyer = t.withIdentity({ subject: userId });
    expect((await buyer.mutation(api.weeklyBrandMissions.claim, { brand: 'Fiot' })).bonus).toBe(0);
    expect((await buyer.mutation(api.weeklyBrandMissions.claim, { brand: 'Suzuko' })).bonus).toBe(0);
    expect(await buyer.mutation(api.weeklyBrandMissions.claim, { brand: 'Reno' })).toEqual({ tokens: 5, bonus: 5, seal: true });
    await expect(buyer.mutation(api.weeklyBrandMissions.claim, { brand: 'Reno' })).rejects.toThrow('zaten alındı');
    const status = await buyer.query(api.weeklyBrandMissions.status, { refreshKey: now });
    expect(status).toMatchObject({ balance: 20, seals: 1, bonusClaimed: true });
  });
  it('kapalı özellikte yeni satın almayı reddeder', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'tk-closed@example.com' });
      await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Alıcı', username: 'tk_closed', avatarInitials: 'AL', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      return userId;
    });
    await expect(t.withIdentity({ subject: userId }).mutation(api.tkShop.buy, { vehicleGameId: 'any' }))
      .rejects.toThrow('şu anda kapalı');
  });
});
