/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import type { FunctionReturnType } from 'convex/server';
import { describe, expect, it } from 'vitest';
import type { Id } from './_generated/dataModel';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

describe('TK Jetonu seri stoğu', () => {
  it('admin katalog modelinden tek koleksiyon serisi oluşturabilir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { userId, sessionId, catalogId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'collectible-admin@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'owner', displayName: 'Yönetici', username: 'collectible_admin', avatarInitials: 'YN', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: now + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId, verifiedAt: now, verifiedUntil: now + 86_400_000 });
      const photoStorageId = await ctx.storage.store(new Blob(['catalog-photo'], { type: 'image/jpeg' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', {
        brand: 'BMV', model: '116i', model3d: 'bmv-116i', category: 'automobile', bodyType: 'Hatchback',
        defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 900_000,
        photos: [photoStorageId], createdAt: now,
      });
      return { userId, sessionId, catalogId };
    });
    const admin = t.withIdentity({ subject: `${userId}|${sessionId}` });
    const args = { catalogId, price: 90, stock: 100, requiredSeals: 0, published: true };
    const offerId = await admin.mutation(api.tkOffers.createCollectible, args);
    await t.run(async ctx => {
      expect(await ctx.db.get(offerId)).toMatchObject({
        collectionKey: 'bmv-116i-tk-collection', collectibleOnly: true, stock: 100, sold: 0,
        vehicle: { brand: 'BMV', model: '116i', mileage: 0, marketValue: 0 },
      });
    });
    await expect(admin.mutation(api.tkOffers.createCollectible, args)).rejects.toThrow('zaten oluşturulmuş');
  });

  it('koleksiyonluk modeli 00001 ile başlatır ve değer/kilometre üretmez', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { users, offerId } = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const photoStorageId = await ctx.storage.store(new Blob(['collection-photo'], { type: 'image/jpeg' }));
      const users: Id<'users'>[] = [];
      for (let n = 0; n < 2; n += 1) {
        const userId = await ctx.db.insert('users', { email: `collectible-buyer-${n}@example.com` });
        const playerId = await ctx.db.insert('players', {
          userId, role: 'player', displayName: `Alıcı ${n}`, username: `collectible_buyer_${n}`, avatarInitials: 'AL', city: 'Adana',
          balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
          purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
          followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
          unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
        });
        await ctx.db.insert('tkWallets', { playerId, balance: 40, seals: 0, updatedAt: now });
        users.push(userId);
      }
      const offerId = await ctx.db.insert('tkShopOffers', {
        vehicle: { brand: 'BMV', model: '116i', trim: 'Koleksiyonluk', year: 2026, mileage: 0, category: 'automobile',
          color: 'graphite', colorName: 'Koleksiyon', fuel: 'Benzin', transmission: 'Manuel', bodyType: 'Hatchback',
          model3d: 'bmv-116i', photoStorageId, motorPower: 1, engineVolume: 0, traction: 'Koleksiyon', marketValue: 0,
          rarity: 'rare', specialName: '',
          condition: { enginePercent: 100, transmissionPercent: 100, bodyPercent: 100, overallPercent: 100,
            paintedParts: [], replacedParts: [], damageRecord: 0, airbagStatus: 'original', mileageVerified: false } },
        collectionKey: 'bmv-116i-tk-collection', collectibleOnly: true, price: 15, requiredSeals: 0,
        stock: 10, sold: 0, published: true, createdAt: now, updatedAt: now,
      });
      return { users, offerId };
    });
    const first = await t.withIdentity({ subject: users[0] }).mutation(api.tkShop.buyOffer, { offerId });
    const second = await t.withIdentity({ subject: users[1] }).mutation(api.tkShop.buyOffer, { offerId });
    expect([first.serialNumber, second.serialNumber]).toEqual(['00001', '00002']);
    await t.run(async ctx => {
      const cars = await ctx.db.query('vehicles').withIndex('by_collectionKey', q => q.eq('collectionKey', 'bmv-116i-tk-collection')).collect();
      expect(cars.map(car => car.serialNumber).sort()).toEqual(['00001', '00002']);
      for (const car of cars) expect(car).toMatchObject({ collectibleOnly: true, marketValue: 0, mileage: 0 });
      expect((await ctx.db.get(offerId))?.sold).toBe(2);
    });
  });

  it('bir oyuncuya aynı seriden ikinci aracı satmaz; sonraki oyuncuya sıradaki numarayı verir', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { users, offerId } = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const photoStorageId = await ctx.storage.store(new Blob(['collection-photo'], { type: 'image/jpeg' }));
      const users: Id<'users'>[] = [];
      for (let n = 0; n < 2; n += 1) {
        const userId = await ctx.db.insert('users', { email: `serial-buyer-${n}@example.com` });
        const playerId = await ctx.db.insert('players', {
          userId, role: 'player', displayName: `Alıcı ${n}`, username: `serial_buyer_${n}`, avatarInitials: 'AL', city: 'Adana',
          balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
          purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
          followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
          unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
        });
        await ctx.db.insert('tkWallets', { playerId, balance: 40, seals: 1, updatedAt: now });
        users.push(userId);
      }
      const offerId = await ctx.db.insert('tkShopOffers', {
        vehicle: { brand: 'Fiot', model: 'Pando', trim: 'Koleksiyon', year: 2022, mileage: 100, category: 'automobile',
          color: 'red', colorName: 'Kırmızı', fuel: 'Benzin', transmission: 'Manuel', bodyType: 'Hatchback',
          model3d: 'fiot-pando', photoStorageId,
          motorPower: 100, engineVolume: 1200, traction: 'Önden Çekiş', marketValue: 100_000,
          rarity: 'rare', specialName: 'Seri',
          condition: { enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, overallPercent: 90,
            paintedParts: [], replacedParts: [], damageRecord: 0, airbagStatus: 'original', mileageVerified: true } },
        collectionKey: 'fiot-pando-seri', price: 15, requiredSeals: 1, stock: 3, sold: 0,
        published: true, createdAt: now, updatedAt: now,
      });
      return { users, offerId };
    });
    const firstBuyer = t.withIdentity({ subject: users[0] });
    const secondBuyer = t.withIdentity({ subject: users[1] });
    expect((await firstBuyer.mutation(api.tkShop.buyOffer, { offerId })).serialNumber).toBe('#001/003');
    await expect(firstBuyer.mutation(api.tkShop.buyOffer, { offerId }))
      .rejects.toThrow('zaten bir araç aldın');
    expect((await secondBuyer.mutation(api.tkShop.buyOffer, { offerId })).serialNumber).toBe('#002/003');
    await t.run(async ctx => {
      expect((await ctx.db.get(offerId))?.sold).toBe(2);
      const sales = await ctx.db.query('tkShopSales').withIndex('by_offer_purchasedAt', q => q.eq('offerId', offerId)).collect();
      expect(sales).toHaveLength(2);
    });
  });

  it('ilk 100 serinin arkasındaki koleksiyonları da sayfalar', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const photoStorageId = await ctx.storage.store(new Blob(['collection-photo'], { type: 'image/jpeg' }));
      for (let index = 0; index < 105; index += 1) {
        await ctx.db.insert('tkShopOffers', {
          vehicle: { brand: 'Fiot', model: `Pando ${index}`, trim: 'Koleksiyon', year: 2022, mileage: 100, category: 'automobile',
            color: 'red', colorName: 'Kırmızı', fuel: 'Benzin', transmission: 'Manuel', bodyType: 'Hatchback',
            model3d: `fiot-pando-${index}`, photoStorageId,
            motorPower: 100, engineVolume: 1200, traction: 'Önden Çekiş', marketValue: 100_000,
            rarity: 'rare', specialName: `Seri ${index}`,
            condition: { enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, overallPercent: 90,
              paintedParts: [], replacedParts: [], damageRecord: 0, airbagStatus: 'original', mileageVerified: true } },
          collectionKey: `fiot-pando-seri-${index}`, price: 15, requiredSeals: 1, stock: 5, sold: 0,
          published: true, createdAt: now + index, updatedAt: now + index,
        });
      }
    });
    let cursor: string | null = null;
    let total = 0;
    do {
      const page: FunctionReturnType<typeof api.tkShop.offerCatalogPaged> = await t.query(
        api.tkShop.offerCatalogPaged,
        { refreshKey: now, paginationOpts: { cursor, numItems: 25 } },
      );
      total += page.page.length;
      cursor = page.isDone ? null : page.continueCursor;
      if (page.isDone) break;
    } while (cursor);
    expect(total).toBe(105);
  });

  it('son araç için eşzamanlı taleplerde yalnızca bir satış yapar', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { users, offerId } = await t.run(async ctx => {
      await ctx.db.insert('tkFeatureSettings', { key: 'tk-token', enabled: true, updatedAt: now });
      const photoStorageId = await ctx.storage.store(new Blob(['collection-photo'], { type: 'image/jpeg' }));
      const users: Id<'users'>[] = [];
      for (let n = 0; n < 2; n += 1) {
        const userId = await ctx.db.insert('users', { email: `offer-buyer-${n}@example.com` });
        const playerId = await ctx.db.insert('players', {
          userId, role: 'player', displayName: `Alıcı ${n}`, username: `offer_buyer_${n}`, avatarInitials: 'AL', city: 'Adana',
          balance: 1_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
          purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
          followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
          unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
        });
        await ctx.db.insert('tkWallets', { playerId, balance: 20, seals: 1, updatedAt: now });
        users.push(userId);
      }
      const offerId = await ctx.db.insert('tkShopOffers', {
        vehicle: { brand: 'Yamaha', model: 'R1', trim: 'Koleksiyon', year: 2022, mileage: 100, category: 'motorcycle',
          color: 'red', colorName: 'Kırmızı', fuel: 'Benzin', transmission: 'Manuel', bodyType: 'Hatchback',
          model3d: 'fiot-pando', photoStorageId,
          motorPower: 100, engineVolume: 1200, traction: 'Önden Çekiş', marketValue: 100_000,
          rarity: 'unique', specialName: 'Biricik',
          condition: { enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, overallPercent: 90,
            paintedParts: [], replacedParts: [], damageRecord: 0, airbagStatus: 'original', mileageVerified: true } },
        collectionKey: 'yamaha-r1-biricik', price: 15, requiredSeals: 1, stock: 1, sold: 0,
        published: true, createdAt: now, updatedAt: now,
      });
      return { users, offerId };
    });
    const outcomes = await Promise.allSettled(users.map(subject =>
      t.withIdentity({ subject }).mutation(api.tkShop.buyOffer, { offerId })));
    expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter(result => result.status === 'rejected')).toHaveLength(1);
    await t.run(async ctx => {
      const offer = await ctx.db.get(offerId);
      expect(offer?.sold).toBe(1);
      const cars = await ctx.db.query('vehicles').withIndex('by_collectionKey', q => q.eq('collectionKey', 'yamaha-r1-biricik')).collect();
      expect(cars).toHaveLength(1);
      expect(cars[0].serialNumber).toBe('#001');
      expect(cars[0].tkTokenPurchasedAt).toBeTypeOf('number');
      expect(cars[0]).toMatchObject({ category: 'motorcycle', categoryLabel: 'Motosiklet' });
      const stats = await ctx.db.query('tkShopStats').withIndex('by_key', q => q.eq('key', 'tk-shop')).unique();
      expect(stats).toMatchObject({ sales: 1, spentTokens: 15 });
      const wallets = await ctx.db.query('tkWallets').collect();
      expect(wallets.map(wallet => wallet.balance).sort((a, b) => a - b)).toEqual([5, 20]);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
      const sales = await ctx.db.query('tkShopSales').collect();
      expect(sales).toHaveLength(1);
      expect(sales[0]).toMatchObject({ offerId, serialNumber: '#001', price: 15 });
    });
  });
});
