/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { pickWeightedIndex } from '../shared/tkChests';

describe('TK sandıkları', () => {
  it('doğrulanmış reklam günde yalnızca bir ücretsiz Şehir Sandığı verir; jeton alımı sürer', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'chest-ad@example.com' });
      await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Reklam Oyuncusu', username: 'chest_ad', avatarInitials: 'RO', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const player = await ctx.db.query('players').first();
      await ctx.db.insert('tkWallets', { playerId: player!._id, balance: 100, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const model = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: model, updatedAt: now });
      await ctx.db.insert('tkChestConfigs', { tier: 'city', price: 50, published: true, version: 1, updatedAt: now });
      await ctx.db.insert('tkChestEntries', { tier: 'city', catalogId, weight: 10_000 });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    expect(await player.query(api.tkChests.dailyAdStatus, {})).toMatchObject({ usedToday: false });
    const intent = await player.mutation(api.tkChests.createAdIntent, {});
    expect(intent.nonce).toMatch(/^chest-[0-9a-f-]+$/);
    expect(await player.mutation(api.tkChests.createAdIntent, {})).toMatchObject({ nonce: intent.nonce, resumed: true });
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(0);
    await player.mutation(api.tkChests.cancelAdIntent, { nonce: intent.nonce });
    await expect(t.mutation(internal.tkChests.grantAdChest, { nonce: intent.nonce, accountToken: intent.accountToken,
      providerTransactionId: 'chest-ad-cancelled', callbackTimestamp: Date.now() })).rejects.toThrow('süresi geçersiz');
    const active = await player.mutation(api.tkChests.createAdIntent, {});
    expect(active.nonce).not.toBe(intent.nonce);
    expect(active.nonce).toMatch(/^chest-[0-9a-f-]+$/);
    await expect(t.mutation(internal.tkChests.grantAdChest, { nonce: active.nonce, accountToken: 'wrong',
      providerTransactionId: 'chest-ad-1', callbackTimestamp: Date.now() })).rejects.toThrow('eşleşmiyor');
    const verified = { nonce: active.nonce, accountToken: active.accountToken,
      providerTransactionId: 'chest-ad-1', callbackTimestamp: Date.now() };
    expect(await t.mutation(internal.tkChests.grantAdChest, verified)).toMatchObject({ duplicate: false });
    expect(await t.mutation(internal.tkChests.grantAdChest, verified)).toMatchObject({ duplicate: true });
    expect(await player.query(api.tkChests.dailyAdStatus, {})).toMatchObject({ usedToday: true });
    await expect(player.mutation(api.tkChests.createAdIntent, {})).rejects.toThrow('Bugünkü');
    const freeInventory = await player.query(api.battlePass.chestInventory, {});
    expect(freeInventory).toHaveLength(1);
    expect(freeInventory[0].source).toBe('rewarded_ad');
    expect(await player.query(api.battlePass.chestDetail, { inventoryId: freeInventory[0].id })).toMatchObject({ entries: [{ brand: 'Fiot' }] });
    await player.mutation(api.tkChests.buyToInventory, { tier: 'city', requestId: 'chest-ad-paid-purchase-1',
      expectedVersion: 1, expectedPrice: 50 });
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(2);
    await t.run(async ctx => {
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(50);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
    });
  });
  it('katalogdan kapalı taslaklar oluşturur ve tekrar çalışınca mevcut ayarları korur', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async ctx => {
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const modelFile = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      for (const [index, value] of [800_000, 2_000_000, 5_000_000, 15_000_000].entries()) {
        const slug = `chest-model-${index}`;
        await ctx.db.insert('vehicleCatalog', { brand: `Marka ${index}`, model: `Model ${index}`, model3d: slug,
          category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
          baseMarketValue: value, photos: [photo], createdAt: now + index });
        await ctx.db.insert('vehicleModels', { slug, storageId: modelFile, updatedAt: now });
      }
    });
    const staged = await t.mutation(internal.tkChests.stageRecommendedPools, {});
    expect(staged.map(row => row.status)).toEqual(['staged', 'staged', 'staged']);
    await t.run(async ctx => {
      const configs = await ctx.db.query('tkChestConfigs').collect();
      expect(configs.map(row => row.published)).toEqual([false, false, false]);
      for (const tier of ['city', 'garage', 'prestige'] as const) {
        const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', tier)).collect();
        expect(entries.reduce((total, row) => total + row.weight, 0)).toBe(10_000);
      }
    });
    expect((await t.mutation(internal.tkChests.stageRecommendedPools, {})).map(row => row.status))
      .toEqual(['existing', 'existing', 'existing']);
    await t.run(async ctx => {
      expect(await ctx.db.query('tkChestConfigs').collect()).toHaveLength(3);
      expect(await ctx.db.query('tkChestEntries').collect()).toHaveLength(4);
    });
  });

  it('kapalı sandık satılmaz; satın alınan sandık dolu garajda açılmaz', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'chest-capacity@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Dolu Garaj', username: 'chest_capacity', avatarInitials: 'DG', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('vehicleOwnershipSummaries', { playerId, activeOwnedCount: 12, activeListedCount: 0, updatedAt: now });
      await ctx.db.insert('tkWallets', { playerId, balance: 100, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const modelFile = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: modelFile, updatedAt: now });
      await ctx.db.insert('tkChestConfigs', { tier: 'city', price: 50, published: false, version: 1, updatedAt: now });
      await ctx.db.insert('tkChestEntries', { tier: 'city', catalogId, weight: 10_000 });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    const args = { tier: 'city' as const, requestId: 'chest-capacity-request-1', expectedVersion: 1, expectedPrice: 50 };
    await expect(player.mutation(api.tkChests.buyToInventory, args)).rejects.toThrow('kapalı');
    await t.run(async ctx => {
      const config = await ctx.db.query('tkChestConfigs').first();
      await ctx.db.patch(config!._id, { published: true });
      const entry = await ctx.db.query('tkChestEntries').first();
      await ctx.db.patch(entry!.catalogId, { baseMarketValue: 20_000_000 });
    });
    await expect(player.mutation(api.tkChests.buyToInventory, args)).rejects.toThrow('TK kesilmedi');
    await t.run(async ctx => {
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(100);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(0);
      const entry = await ctx.db.query('tkChestEntries').first();
      await ctx.db.patch(entry!.catalogId, { baseMarketValue: 400_000 });
    });
    const bought = await player.mutation(api.tkChests.buyToInventory, args);
    await expect(player.mutation(api.tkChests.open, { ...args, inventoryId: bought.inventoryId, expectedPrice: 0 }))
      .rejects.toThrow('Garajın dolu');
    await t.run(async ctx => {
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(50);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
      expect(await ctx.db.query('battlePassChestInventory').collect()).toHaveLength(1);
      expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(0);
      expect(await ctx.db.query('vehicles').collect()).toHaveLength(0);
    });
  });

  it('ağırlık sınırlarını doğru seçer', () => {
    expect(pickWeightedIndex([8500, 1400, 100], 0)).toBe(0);
    expect(pickWeightedIndex([8500, 1400, 100], 0.85)).toBe(1);
    expect(pickWeightedIndex([8500, 1400, 100], 0.9999)).toBe(2);
  });

  it('üç sandığı envanterde tutar, dördüncüyü ücret almadan reddeder', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'chest-three-slots@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Üç Yuva', username: 'chest_three_slots', avatarInitials: 'ÜY', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 200, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const model = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: model, updatedAt: now });
      await ctx.db.insert('tkChestConfigs', { tier: 'city', price: 50, published: true, version: 1, updatedAt: now });
      await ctx.db.insert('tkChestEntries', { tier: 'city', catalogId, weight: 10_000 });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    const ids = [];
    for (let index = 0; index < 3; index++) {
      const result = await player.mutation(api.tkChests.buyToInventory, { tier: 'city',
        requestId: `chest-inventory-buy-${index}`, expectedVersion: 1, expectedPrice: 50 });
      ids.push(result.inventoryId);
    }
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(3);
    await expect(player.mutation(api.tkChests.buyToInventory, { tier: 'city', requestId: 'chest-inventory-buy-4',
      expectedVersion: 1, expectedPrice: 50 })).rejects.toThrow('Sandık envanteriniz dolu');
    await t.run(async ctx => {
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(50);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(3);
      expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(0);
      expect(await ctx.db.query('vehicles').collect()).toHaveLength(0);
    });
    await expect(player.mutation(api.tkChests.open, { tier: 'city', requestId: 'chest-direct-open-1',
      expectedVersion: 1, expectedPrice: 50 })).rejects.toThrow('önce satın alıp envanterinden aç');
    const opened = await player.mutation(api.tkChests.open, { tier: 'city', inventoryId: ids[0],
      requestId: 'chest-inventory-open-1', expectedVersion: 1, expectedPrice: 0 });
    expect(opened.delivered).toBe(false);
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(2);
  });

  it('tek istek için bir kez jeton düşer ve bir araç verir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'chest-player@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'owner', displayName: 'Sandık Oyuncusu', username: 'chest_player', avatarInitials: 'SO', city: 'Adana',
        balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 100, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['car-photo'], { type: 'image/png' }));
      const modelFile = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: modelFile, updatedAt: now });
      await ctx.db.insert('tkChestConfigs', { tier: 'city', price: 50, published: true, version: 1, updatedAt: now });
      await ctx.db.insert('tkChestEntries', { tier: 'city', catalogId, weight: 10_000 });
      return userId;
    });
    const player = t.withIdentity({ subject: userId });
    const args = { tier: 'city' as const, requestId: 'chest-request-0001', expectedVersion: 1, expectedPrice: 50 };
    const bought = await player.mutation(api.tkChests.buyToInventory, args);
    expect(await player.mutation(api.tkChests.buyToInventory, args)).toMatchObject({ inventoryId: bought.inventoryId, balance: 50 });
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(1);
    await t.run(async ctx => { expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(0); });
    const openArgs = { ...args, expectedPrice: 0, inventoryId: bought.inventoryId };
    const first = await player.mutation(api.tkChests.open, openArgs);
    const retry = await player.mutation(api.tkChests.open, openArgs);
    expect(first.vehicleGameId).toBe(retry.vehicleGameId);
    expect(first).toMatchObject({ brand: 'Fiot', model: 'Pando', balance: 50, price: 50, delivered: false });
    expect(await player.query(api.tkChests.receiptByRequest, { requestId: args.requestId }))
      .toMatchObject({ vehicleGameId: first.vehicleGameId, balance: 50, delivered: false });
    expect(await player.query(api.tkChests.pending, {})).toMatchObject({ requestId: args.requestId, tier: 'city', inventoryId: bought.inventoryId });
    await t.run(async ctx => {
      expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(1);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(50);
      expect((await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', 'city')).unique())).toMatchObject({ opened: 0, spentTokens: 50 });
      expect(await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first.vehicleGameId)).unique()).toBeNull();
    });
    await expect(player.mutation(api.tkChests.open, { ...openArgs, requestId: 'chest-request-0002' }))
      .rejects.toThrow('yarım kalan');
    expect(await player.mutation(api.tkChests.complete, { requestId: args.requestId })).toMatchObject({ delivered: true });
    expect(await player.mutation(api.tkChests.complete, { requestId: args.requestId })).toMatchObject({ delivered: true });
    expect(await player.query(api.tkChests.pending, {})).toBeNull();
    await t.run(async ctx => {
      expect((await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first.vehicleGameId)).unique())?.ownerType).toBe('player');
      expect(await ctx.db.query('vehicles').collect()).toHaveLength(1);
      expect((await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', 'city')).unique())).toMatchObject({ opened: 1, spentTokens: 50 });
    });
    await expect(player.mutation(api.tkChests.buyToInventory, { ...args, requestId: 'chest-buy-request-0002', expectedPrice: 125 }))
      .rejects.toThrow('ayarı değişti');
    const bought2 = await player.mutation(api.tkChests.buyToInventory, { ...args, requestId: 'chest-buy-request-0002' });
    await player.mutation(api.tkChests.open, { ...openArgs, inventoryId: bought2.inventoryId, requestId: 'chest-request-0002' });
    await player.mutation(api.tkChests.complete, { requestId: 'chest-request-0002' });
    await expect(player.mutation(api.tkChests.buyToInventory, { ...args, requestId: 'chest-request-0003' }))
      .rejects.toThrow('yetersiz');
    await expect(player.mutation(api.tkChests.open, { ...openArgs, tier: 'garage' }))
      .rejects.toThrow('farklı bir sandık türüne');
    await t.run(async ctx => {
      expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(2);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(2);
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(0);
      expect((await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', 'city')).unique())).toMatchObject({ opened: 2, spentTokens: 100 });
      const catalog = (await ctx.db.query('vehicleCatalog').first())!;
      await ctx.db.patch(catalog._id, { brand: 'Yeni Marka', model: 'Yeni Model', baseMarketValue: 9_000_000 });
      const won = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first.vehicleGameId)).unique())!;
      await ctx.db.patch(won._id, { mileage: 999_999, marketValue: 1 });
    });
    expect(await player.query(api.tkChests.receiptByRequest, { requestId: args.requestId }))
      .toMatchObject({ brand: 'Fiot', model: 'Pando', marketValue: 400_000 });
  });

  it('oyuncunun sandık ayarlarını değiştirmesine izin vermez', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const userId = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'chest-settings-player@example.com' });
      await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Oyuncu', username: 'chest_settings_player', avatarInitials: 'OY', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      return userId;
    });
    await expect(t.withIdentity({ subject: userId }).mutation(api.tkChests.saveSettings,
      { tier: 'city', price: 1, published: true, entries: [] }))
      .rejects.toThrow('admin');
  });

  it('admin katalog araması ilk 60 kayıt dışındaki modeli bulur', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { userId, sessionId, targetId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'chest-search-admin@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'admin', displayName: 'Admin', username: 'chest_search_admin', avatarInitials: 'AD', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: now + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId,
        verifiedAt: now, verifiedUntil: now + 86_400_000 });
      const targetId = await ctx.db.insert('vehicleCatalog', {
        brand: 'Nadir', model: 'Özel', normalizedKey: 'nadir__özel', model3d: 'nadir-ozel',
        category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
        baseMarketValue: 1_000_000, photos: [], createdAt: now,
      });
      for (let index = 0; index < 61; index += 1) await ctx.db.insert('vehicleCatalog', {
        brand: 'Sıradan', model: `Model ${index}`, normalizedKey: `sıradan__model ${index}`,
        model3d: `model-${index}`, category: 'automobile', bodyType: 'Sedan',
        defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
        baseMarketValue: 500_000, photos: [], createdAt: now + index + 1,
      });
      return { userId, sessionId, targetId };
    });
    const admin = t.withIdentity({ subject: `${userId}|${sessionId}` });
    const firstPage = await admin.query(api.tkChests.adminCatalog, { paginationOpts: { cursor: null, numItems: 60 } });
    expect(firstPage.page.some(row => row.id === targetId)).toBe(false);
    const backfill = makeFunctionReference<'mutation', { cursor?: string },
      { scanned: number; patched: number; isDone: boolean }>('migrations/backfillCatalogSearchText:run');
    expect(await t.mutation(backfill, {}))
      .toMatchObject({ scanned: 62, patched: 62, isDone: true });
    expect(await t.mutation(backfill, {}))
      .toMatchObject({ scanned: 62, patched: 0, isDone: true });
    for (const search of ['Nadir', 'Özel']) {
      const searchPage = await admin.query(api.tkChests.adminCatalog, {
        search, paginationOpts: { cursor: null, numItems: 60 },
      });
      expect(searchPage.page.map(row => row.id)).toEqual([targetId]);
    }
  });

  it('admin yayımlamada toplam olasılığı doğrular ve fiyat değişince sürümü artırır', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { userId, sessionId, catalogId, buyerUserId } = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const userId = await ctx.db.insert('users', { email: 'chest-admin@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'admin', displayName: 'Admin', username: 'chest_admin', avatarInitials: 'AD', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: now + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId,
        verifiedAt: now, verifiedUntil: now + 86_400_000 });
      const buyerUserId = await ctx.db.insert('users', { email: 'chest-snapshot-buyer@example.com' });
      const buyerId = await ctx.db.insert('players', {
        userId: buyerUserId, role: 'player', displayName: 'Alıcı', username: 'chest_snapshot_buyer', avatarInitials: 'AL', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId: buyerId, balance: 100, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const model = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, yearsData: [{ year: 2020, marketValue: 300_000 }, { year: 2024, marketValue: 500_000 }],
        photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: model, updatedAt: now });
      return { userId, sessionId, catalogId, buyerUserId };
    });
    const admin = t.withIdentity({ subject: `${userId}|${sessionId}` });
    const excluded = await t.run(async ctx => {
      const source = await ctx.db.get(catalogId);
      const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', source!.model3d)).unique();
      const classicId = await ctx.db.insert('vehicleCatalog', { brand: 'Klasik', model: 'Özel', model3d: 'classic-test',
        category: 'classic', bodyType: 'Coupe', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 500_000, photos: source!.photos, createdAt: now });
      const luxuryId = await ctx.db.insert('vehicleCatalog', { brand: 'Lüks', model: 'Özel', model3d: 'luxury-test',
        category: 'automobile', bodyType: 'Coupe', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik',
        baseMarketValue: 20_000_000, photos: source!.photos, createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'classic-test', storageId: model!.storageId, updatedAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'luxury-test', storageId: model!.storageId, updatedAt: now });
      return { classicId, luxuryId };
    });
    const catalogPage = await admin.query(api.tkChests.adminCatalog, { paginationOpts: { cursor: null, numItems: 10 } });
    expect(catalogPage.page.find(row => row.id === excluded.classicId)).toMatchObject({ eligible: false, recommendedTier: null });
    expect(catalogPage.page.find(row => row.id === excluded.luxuryId)).toMatchObject({ eligible: false, recommendedTier: null });
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'prestige', price: 250, published: true,
      entries: [{ catalogId: excluded.classicId, weight: 10_000 }] })).rejects.toThrow('Klasik araçlar');
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'prestige', price: 250, published: true,
      entries: [{ catalogId: excluded.luxuryId, weight: 10_000 }] })).rejects.toThrow('20 milyon');
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'prestige', price: 250, published: true,
      entries: [{ catalogId, weight: 10_000 }] })).rejects.toThrow('Şehir Sandığı');
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'city', price: 50, published: true,
      entries: [{ catalogId, weight: 9000 }] })).rejects.toThrow('%100');
    expect(await admin.mutation(api.tkChests.saveSettings, { tier: 'city', price: 50, published: true,
      entries: [{ catalogId, weight: 10000 }] })).toBe(1);
    const artworkStorageId = await t.run(async ctx => {
      const artworkStorageId = await ctx.storage.store(new Blob(['chest-image'], { type: 'image/png' }));
      const player = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', userId)).unique();
      await ctx.db.insert('adminUploadIntents', { adminId: player!._id, authSessionId: sessionId,
        token: 'chest-artwork-test', purpose: 'tk_chest_artwork', targetKey: 'garage',
        uploadBoundRequired: true, storageId: artworkStorageId,
        expiresAt: now + 86_400_000, verifiedAt: now });
      return artworkStorageId;
    });
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'city', name: 'Yeni Şehir Sandığı',
      artworkStorageId, price: 60, published: true, entries: [{ catalogId, weight: 10000 }] }))
      .rejects.toThrow('başka akışa ait');
    await t.run(async ctx => {
      const intent = await ctx.db.query('adminUploadIntents').withIndex('by_token', q => q.eq('token', 'chest-artwork-test')).unique();
      await ctx.db.patch(intent!._id, { targetKey: 'city' });
    });
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'city', price: 60, published: true,
      entries: [{ catalogId, weight: 10000, template: { minYear: 2021, maxYear: 2022,
        minMileage: 10_000, maxMileage: 20_000, minCondition: 75, maxCondition: 90 } }] }))
      .rejects.toThrow('katalog fiyatı yok');
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'city', price: 60, published: true,
      entries: [{ catalogId, weight: 10000, template: { minYear: 2020, maxYear: 2024,
        minMileage: 30_000, maxMileage: 10_000, minCondition: 75, maxCondition: 90 } }] }))
      .rejects.toThrow('aralığı geçersiz');
    expect(await admin.mutation(api.tkChests.saveSettings, { tier: 'city', name: 'Yeni Şehir Sandığı', artworkStorageId, price: 60, published: true,
      entries: [{ catalogId, weight: 10000, template: { minYear: 2020, maxYear: 2020,
        minMileage: 10_000, maxMileage: 10_000, minCondition: 90, maxCondition: 90 } }] })).toBe(2);
    const settings = await admin.query(api.tkChests.adminSettings, {});
    expect(settings.find(row => row.tier === 'city')).toMatchObject({ name: 'Yeni Şehir Sandığı', artworkStorageId,
      price: 60, published: true, version: 2,
      entries: [{ minMarketValue: 300_000, maxMarketValue: 300_000, expectedMarketValue: 300_000,
        template: { minYear: 2020, maxYear: 2020, minMileage: 10_000, maxMileage: 10_000,
          minCondition: 90, maxCondition: 90 } }] });
    await t.run(ctx => ctx.db.patch(catalogId, { brand: 'Değişen Marka', model: 'Değişen Model', baseMarketValue: 9_000_000 }));
    expect((await admin.query(api.tkChests.catalog, {}))[0].entries[0]).toMatchObject({
      brand: 'Fiot', model: 'Pando', marketValue: 400_000,
    });
    expect((await admin.query(api.tkChests.catalog, {}))[0]).toMatchObject({ name: 'Yeni Şehir Sandığı' });
    expect((await admin.query(api.tkChests.catalog, {}))[0].artworkUrl).toContain('storage');
    const buyer = t.withIdentity({ subject: buyerUserId });
    const firstReplacement = await t.run(async ctx => {
      const catalog = await ctx.db.get(catalogId);
      const photo = await ctx.storage.store(new Blob(['new-photo'], { type: 'image/png' }));
      await ctx.db.patch(catalogId, { photos: [photo] });
      await ctx.storage.delete(catalog!.photos![0]);
      return photo;
    });
    const purchased = await buyer.mutation(api.tkChests.buyToInventory, { tier: 'city', requestId: 'chest-snapshot-buy-1',
      expectedPrice: 60, expectedVersion: 2 });
    expect(purchased.balance).toBe(40);
    const reward = await buyer.mutation(api.tkChests.open, { tier: 'city', inventoryId: purchased.inventoryId,
      requestId: 'chest-snapshot-request-1', expectedPrice: 0, expectedVersion: 2 });
    expect(reward).toMatchObject({ brand: 'Fiot', model: 'Pando', year: 2020, mileage: 10_000, marketValue: 300_000 });
    expect(reward.delivered).toBe(false);
    const secondReplacement = await t.run(async ctx => {
      const photo = await ctx.storage.store(new Blob(['newer-photo'], { type: 'image/png' }));
      await ctx.db.patch(catalogId, { photos: [photo] });
      await ctx.storage.delete(firstReplacement);
      return photo;
    });
    await buyer.mutation(api.tkChests.complete, { requestId: reward.requestId });
    await t.run(async ctx => {
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', reward.vehicleGameId)).unique();
      expect(condition?.overallPercent).toBe(90);
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', reward.vehicleGameId)).unique();
      expect(vehicle?.acquisitionPhotoStorageId).toBe(secondReplacement);
      const buyerPlayer = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', buyerUserId)).unique();
      const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', buyerPlayer!._id)).unique();
      expect(wallet?.balance).toBe(40);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
    });
    await t.run(ctx => ctx.db.patch(catalogId, { yearsData: [{ year: 2020, marketValue: -1 }] }));
    await expect(admin.mutation(api.tkChests.saveSettings, { tier: 'city', price: 60, published: true,
      entries: [{ catalogId, weight: 10000 }] })).rejects.toThrow('katalog araçları');
  });
});
