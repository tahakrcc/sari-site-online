/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { STORE_PRODUCTS, storeProductById } from '../shared/storeProducts';
import { Environment } from '@apple/app-store-server-library';
import { APPLE_VERIFICATION_TARGETS, assertAppleTransactionFields, assertGooglePurchaseFields, createAppleVerifier, consumeGoogle } from './storeVerification';
import { PROMOTION_DURATION_MS } from '../shared/promotionConfig';

const modules = import.meta.glob('./**/*.*s');

async function playerFixture(t: ReturnType<typeof convexTest>) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'store@example.com' }));
  return await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: 'Store Player',
    username: 'store_player',
    avatarInitials: 'SP',
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Sürücü',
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
  }));
}

async function listingFixture(t: ReturnType<typeof convexTest>, playerId: Id<'players'>) {
  return await t.run(async (ctx) => {
    const gameId = 'store-promotion-listing';
    await ctx.db.insert('listings', {
      gameId, vehicleGameId: 'store-promotion-vehicle', brand: 'Test', model: 'Car', trim: 'Base',
      year: 2025, mileage: 0, price: 1_000_000, location: 'İstanbul', sellerType: 'player',
      sellerId: playerId, sellerName: 'Store Player', sellerRating: 5, status: 'active',
      fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi',
      publishedAt: Date.now(),
    });
    return gameId;
  });
}

describe('game money store', () => {
  it('checks TestFlight sandbox transactions before the production endpoint', () => {
    expect(APPLE_VERIFICATION_TARGETS).toEqual([
      { url: 'https://api.storekit-sandbox.itunes.apple.com', environment: Environment.SANDBOX },
      { url: 'https://api.storekit.itunes.apple.com', environment: Environment.PRODUCTION },
    ]);
  });

  it('rejects unsigned/tampered Apple data and accepts only matching verified fields', async () => {
    await expect(createAppleVerifier(Environment.SANDBOX).verifyAndDecodeTransaction('not.a.signed-apple-payload')).rejects.toBeTruthy();
    const expected = { transactionId: '1234567890', productId: 'com.sariaraba.app.coins75k', accountToken: crypto.randomUUID(), environment: Environment.SANDBOX };
    const payload = { transactionId: expected.transactionId, productId: expected.productId, appAccountToken: expected.accountToken, environment: expected.environment };
    expect(() => assertAppleTransactionFields({ ...payload, bundleId: 'com.sariaraba.app' }, expected)).not.toThrow();
    expect(() => assertAppleTransactionFields({ ...payload, bundleId: 'evil.bundle' }, expected)).toThrow('eşleşmiyor');
    expect(() => assertAppleTransactionFields({ ...payload, bundleId: 'com.sariaraba.app', appAccountToken: crypto.randomUUID() }, expected)).toThrow('TestFlight işlemi');
    expect(() => assertAppleTransactionFields({
      ...payload,
      bundleId: 'com.sariaraba.app',
      appAccountToken: crypto.randomUUID(),
      revocationDate: Date.now(),
    }, expected)).toThrow('iade edilmiş');
    expect(() => assertAppleTransactionFields(
      { ...payload, bundleId: 'com.sariaraba.app', environment: Environment.PRODUCTION, appAccountToken: crypto.randomUUID() },
      { ...expected, environment: Environment.PRODUCTION },
    )).toThrow('bu oyuncu hesabına ait değil');
  });

  it('rejects pending, wrong-account, and ambiguous Google product lines', () => {
    const accountToken = crypto.randomUUID();
    const productId = 'com.sariaraba.app.coins75k';
    const purchased = { purchaseStateContext: { purchaseState: 'PURCHASED' }, productLineItem: [{ productId }], obfuscatedExternalAccountIdentifiers: { obfuscatedExternalAccountId: accountToken } };
    expect(() => assertGooglePurchaseFields(purchased, productId, accountToken)).not.toThrow();
    expect(() => assertGooglePurchaseFields({ ...purchased, purchaseStateContext: { purchaseState: 'PENDING' } }, productId, accountToken)).toThrow('tamamlanmamış');
    expect(() => assertGooglePurchaseFields(purchased, productId, 'wrong-account')).toThrow('hesabına ait değil');
    expect(() => assertGooglePurchaseFields({ ...purchased, productLineItem: [{ productId }, { productId: 'other' }] }, productId, accountToken)).toThrow('ürün kimliği');
  });
  it('keeps the agreed package amounts and bonuses', () => {
    expect(STORE_PRODUCTS.map(({ fallbackPriceTry, coins }) => [fallbackPriceTry, coins])).toEqual([
      [19.9, 75_000],
      [39.9, 160_000],
      [99.9, 425_000],
      [199.9, 900_000],
      [399.9, 2_000_000],
    ]);
    expect(storeProductById('com.sariaraba.app.coins425k')?.popular).toBe(true);
    expect(storeProductById('com.sariaraba.app.coins900k')?.bonusPromotionCount).toBe(2);
    expect(storeProductById('com.sariaraba.app.coins2m')?.bonusPromotionCount).toBe(5);
  });

  it('grants a verified transaction exactly once and writes its ledger', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const args = {
      playerId,
      platform: 'ios' as const,
      productId: 'com.sariaraba.app.coins900k',
      externalTransactionId: 'apple:1234567890',
      tokenFingerprint: 'a'.repeat(64),
      environment: 'Sandbox',
    };

    expect(await t.query(internal.store.isPurchaseRecorded, {
      externalTransactionId: args.externalTransactionId,
      platform: args.platform,
      productId: args.productId,
    })).toBe(false);

    const first = await t.mutation(internal.store.grantVerifiedPurchase, args);
    const duplicate = await t.mutation(internal.store.grantVerifiedPurchase, args);

    expect(first).toMatchObject({ duplicate: false, balance: 1_900_000, coins: 900_000, bonusPromotionCount: 2 });
    expect(duplicate).toMatchObject({ duplicate: true, balance: 1_900_000 });
    expect(await t.query(internal.store.isPurchaseRecorded, {
      externalTransactionId: args.externalTransactionId,
      platform: args.platform,
      productId: args.productId,
    })).toBe(true);
    expect(await t.query(internal.store.isPurchaseRecorded, {
      externalTransactionId: args.externalTransactionId,
      platform: args.platform,
      productId: 'com.sariaraba.app.coins75k',
    })).toBe(false);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(playerId))?.balance).toBe(1_900_000);
      expect(await ctx.db.query('storePurchases').collect()).toHaveLength(1);
      expect(await ctx.db.query('walletTransactions').collect()).toHaveLength(1);
      expect(await ctx.db.query('promotionEntitlements').collect()).toHaveLength(2);
    });
  });

  it.each([
    ['apple', 'ios', 'REFUND'],
    ['apple', 'ios', 'REVOKE'],
    ['google', 'android', 'voided_purchase'],
  ] as const)('preserves an early %s %s %s refund without credit or bonuses', async (provider, platform, eventType) => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const externalTransactionId = `${provider}:early-refund`;
    const event = { provider, eventId: 'early-refund', eventType, externalTransactionId };
    await t.mutation(internal.store.processServerRefund, event);
    await t.mutation(internal.store.processServerRefund, event);
    const args = { playerId, platform, productId: 'com.sariaraba.app.coins900k', externalTransactionId, tokenFingerprint: 'early-token' };
    const result = await t.mutation(internal.store.grantVerifiedPurchase, args);
    expect(result).toMatchObject({ balance: 1_000_000, coins: 0, bonusPromotionCount: 0, refunded: true });
    expect(await t.mutation(internal.store.grantVerifiedPurchase, args)).toMatchObject({ duplicate: true, refunded: true, coins: 0 });
    await t.mutation(internal.store.processServerRefund, event);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(playerId))?.balance).toBe(1_000_000);
      expect(await ctx.db.query('walletTransactions').collect()).toHaveLength(0);
      expect(await ctx.db.query('promotionEntitlements').collect()).toHaveLength(0);
      expect(await ctx.db.query('notifications').collect()).toHaveLength(0);
      expect((await ctx.db.query('storePurchases').first())?.status).toBe('refunded');
      expect(await ctx.db.query('storeServerEvents').collect()).toHaveLength(1);
    });
    const other = await t.mutation(internal.store.grantVerifiedPurchase, { ...args, externalTransactionId: `${provider}:other`, tokenFingerprint: 'other-token' });
    expect(other).toMatchObject({ balance: 1_900_000, coins: 900_000, bonusPromotionCount: 2 });
  });

  it('honors legacy ignored refunds but not unrelated store events', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('storeServerEvents', { provider: 'apple', eventId: 'legacy', eventType: 'REFUND', externalTransactionId: 'apple:legacy', outcome: 'ignored', createdAt: 1 });
      await ctx.db.insert('storeServerEvents', { provider: 'apple', eventId: 'info', eventType: 'CONSUMPTION_REQUEST', externalTransactionId: 'apple:info', outcome: 'ignored', createdAt: 2 });
    });
    const args = { playerId, platform: 'ios' as const, productId: 'com.sariaraba.app.coins900k', externalTransactionId: 'apple:legacy', tokenFingerprint: 'legacy-token' };
    expect(await t.mutation(internal.store.grantVerifiedPurchase, args)).toMatchObject({ refunded: true, balance: 1_000_000 });
    expect(await t.mutation(internal.store.grantVerifiedPurchase, { ...args, externalTransactionId: 'apple:info', tokenFingerprint: 'info-token' })).toMatchObject({ coins: 900_000, balance: 1_900_000 });
  });

  it('replays a legacy ignored refund after the purchase was credited exactly once', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const event = { provider: 'apple' as const, eventId: 'legacy-replay', eventType: 'REFUND', externalTransactionId: 'apple:replay' };
    await t.mutation(internal.store.grantVerifiedPurchase, { playerId, platform: 'ios', productId: 'com.sariaraba.app.coins900k', externalTransactionId: event.externalTransactionId, tokenFingerprint: 'replay-token' });
    await t.run(ctx => ctx.db.insert('storeServerEvents', { ...event, outcome: 'ignored', createdAt: 1 }));
    expect(await t.mutation(internal.store.processServerRefund, event)).toMatchObject({ outcome: 'processed' });
    await t.mutation(internal.store.processServerRefund, event);
    expect((await t.run(ctx => ctx.db.get(playerId)))?.balance).toBe(1_000_000);
    expect(await t.run(ctx => ctx.db.query('walletTransactions').collect())).toHaveLength(2);
  });

  it('rejects products outside the server allowlist', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    await expect(t.mutation(internal.store.grantVerifiedPurchase, {
      playerId,
      platform: 'android',
      productId: 'fake.coins.unlimited',
      externalTransactionId: 'google:fake',
      tokenFingerprint: 'b'.repeat(64),
    })).rejects.toThrow('Bilinmeyen');
  });

  it('persists consume finalization recovery and refunds once per provider event', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const externalTransactionId = 'google:finalization-test';
    await t.mutation(internal.store.grantVerifiedPurchase, { playerId, platform: 'android', productId: 'com.sariaraba.app.coins75k', externalTransactionId, tokenFingerprint: 'c'.repeat(64), serverFinalizationRequired: true });
    await t.mutation(internal.store.markServerFinalization, { externalTransactionId, completed: false, errorCode: 'consume_failed' });
    await t.mutation(internal.store.markServerFinalization, { externalTransactionId, completed: true });
    const first = await t.mutation(internal.store.processServerRefund, { provider: 'google', eventId: 'refund-1', eventType: 'voided', externalTransactionId });
    const duplicate = await t.mutation(internal.store.processServerRefund, { provider: 'google', eventId: 'refund-1', eventType: 'voided', externalTransactionId });
    expect(first).toEqual({ duplicate: false, outcome: 'processed' });
    expect(duplicate).toEqual({ duplicate: true, outcome: 'processed' });
    await t.run(async (ctx) => {
      const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', externalTransactionId)).unique();
      expect(purchase).toMatchObject({ status: 'refunded', serverFinalizationStatus: 'completed', serverFinalizationAttempts: 2 });
      expect(await ctx.db.query('storeServerEvents').collect()).toHaveLength(1);
      expect(await ctx.db.query('walletTransactions').collect()).toHaveLength(2);
    });
  });

  it('revokes an active IAP promotion and unused bonuses on refund exactly once', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const listingGameId = await listingFixture(t, playerId);
    const userId = await t.run(async (ctx) => (await ctx.db.get(playerId))!.userId);
    const externalTransactionId = 'apple:promotion-refund';
    await t.mutation(internal.store.grantVerifiedPurchase, {
      playerId, platform: 'ios', productId: 'com.sariaraba.app.coins900k',
      externalTransactionId, tokenFingerprint: 'd'.repeat(64),
    });
    const client = t.withIdentity({ subject: userId });
    const promotion = await client.mutation(api.ads.usePackageRight, { listingGameId });
    expect(promotion.expiresAt).toBeGreaterThan(Date.now());
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(1);

    const args = { provider: 'apple' as const, eventId: 'promotion-refund-1', eventType: 'REFUND', externalTransactionId };
    expect(await t.mutation(internal.store.processServerRefund, args)).toEqual({ duplicate: false, outcome: 'processed' });
    expect(await t.mutation(internal.store.processServerRefund, args)).toEqual({ duplicate: true, outcome: 'processed' });
    expect(await t.mutation(internal.store.processServerRefund, { ...args, eventId: 'promotion-refund-2' })).toEqual({ duplicate: false, outcome: 'ignored' });
    expect(await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId })).toBeNull();
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(0);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.featuredUntil).toBeUndefined();
      const rights = await ctx.db.query('promotionEntitlements').collect();
      expect(rights).toHaveLength(1);
      expect(rights[0]).toMatchObject({ status: 'used', source: 'iap', listingGameId, revokedAt: expect.any(Number) });
      expect((await ctx.db.get(playerId))?.balance).toBe(1_000_000);
      expect((await ctx.db.query('walletTransactions').collect()).filter((tx) => tx.type === 'iap_refund')).toHaveLength(1);
    });
  });

  it('keeps a separate promotion when used IAP rights are refunded through direct reconciliation', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const listingGameId = await listingFixture(t, playerId);
    const userId = await t.run(async (ctx) => (await ctx.db.get(playerId))!.userId);
    const externalTransactionId = 'google:stacked-promotion-refund';
    await t.mutation(internal.store.grantVerifiedPurchase, {
      playerId, platform: 'android', productId: 'com.sariaraba.app.coins900k',
      externalTransactionId, tokenFingerprint: 'e'.repeat(64),
    });
    const client = t.withIdentity({ subject: userId });
    await client.mutation(api.ads.usePackageRight, { listingGameId });
    await client.mutation(api.ads.usePackageRight, { listingGameId });
    await t.run(async (ctx) => {
      await ctx.db.insert('promotionEntitlements', {
        playerId, source: 'weekly_mission', durationHours: 3, status: 'available',
        createdAt: Date.now(),
      });
    });
    const unrelated = await client.mutation(api.ads.usePackageRight, { listingGameId });
    const beforeRefund = Date.now();
    const refunded = await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId });
    expect(refunded?.balance).toBe(1_000_000);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.featuredUntil).toBeGreaterThanOrEqual(beforeRefund + PROMOTION_DURATION_MS - 1000);
      expect(listing?.featuredUntil).toBeLessThanOrEqual(Date.now() + PROMOTION_DURATION_MS + 1000);
      expect(listing?.featuredUntil).toBeLessThan(unrelated.expiresAt);
      const rights = await ctx.db.query('promotionEntitlements').collect();
      expect(rights.filter((right) => right.source === 'iap' && right.revokedAt !== undefined)).toHaveLength(2);
      expect(rights.find((right) => right.source === 'weekly_mission')?.status).toBe('used');
      expect(rights.find((right) => right.source === 'weekly_mission')?.revokedAt).toBeUndefined();
    });
    expect(await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId })).toBeNull();
  });

  it('repairs a previously refunded purchase without shortening the listing twice', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const listingGameId = await listingFixture(t, playerId);
    const userId = await t.run(async (ctx) => (await ctx.db.get(playerId))!.userId);
    const externalTransactionId = 'apple:historical-refund';
    await t.mutation(internal.store.grantVerifiedPurchase, {
      playerId, platform: 'ios', productId: 'com.sariaraba.app.coins900k',
      externalTransactionId, tokenFingerprint: 'f'.repeat(64),
    });
    await t.withIdentity({ subject: userId }).mutation(api.ads.usePackageRight, { listingGameId });
    await t.run(async (ctx) => {
      const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', externalTransactionId)).unique();
      await ctx.db.patch(purchase!._id, { status: 'refunded', refundedAt: Date.now() });
    });
    expect((await t.mutation(internal.migrations.reconcileRefundedPromotions.run, {})).done).toBe(true);
    const firstExpiry = await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      const rights = await ctx.db.query('promotionEntitlements').collect();
      expect(rights).toHaveLength(1);
      expect(rights[0].revokedAt).toBeDefined();
      return listing?.featuredUntil ?? null;
    });
    expect(firstExpiry).toBeNull();
    expect((await t.mutation(internal.migrations.reconcileRefundedPromotions.run, {})).done).toBe(true);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.featuredUntil ?? null).toBe(firstExpiry);
    });
  });

  it('deducts only the future remainder of a partially consumed bonus', async () => {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const listingGameId = await listingFixture(t, playerId);
    const externalTransactionId = 'google:partially-consumed-refund';
    await t.mutation(internal.store.grantVerifiedPurchase, {
      playerId, platform: 'android', productId: 'com.sariaraba.app.coins900k',
      externalTransactionId, tokenFingerprint: '1'.repeat(64),
    });
    const beforeRefund = Date.now();
    await t.run(async (ctx) => {
      const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', externalTransactionId)).unique();
      const rights = await ctx.db.query('promotionEntitlements').withIndex('by_purchase', (q) => q.eq('purchaseId', purchase!._id)).take(3);
      await ctx.db.patch(rights[0]._id, {
        status: 'used', listingGameId, usedAt: beforeRefund - 2 * 60 * 60 * 1000,
        expiresAt: beforeRefund + 60 * 60 * 1000,
      });
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      await ctx.db.patch(listing!._id, { featuredUntil: beforeRefund + 4 * 60 * 60 * 1000 });
      await ctx.db.insert('promotionEntitlements', {
        playerId, source: 'weekly_mission', durationHours: 3, status: 'used',
        listingGameId, createdAt: beforeRefund - 2 * 60 * 60 * 1000,
        usedAt: beforeRefund - 2 * 60 * 60 * 1000,
        expiresAt: beforeRefund + 4 * 60 * 60 * 1000,
      });
      const balance = await ctx.db.query('promotionEntitlementBalances').withIndex('by_playerId', (q) => q.eq('playerId', playerId)).unique();
      await ctx.db.patch(balance!._id, { availableCount: 1 });
    });
    await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId });
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.featuredUntil).toBeGreaterThanOrEqual(beforeRefund + PROMOTION_DURATION_MS - 1000);
      expect(listing?.featuredUntil).toBeLessThanOrEqual(beforeRefund + PROMOTION_DURATION_MS + 1000);
    });
  });

  it('preserves later rights across sequential purchase refunds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const t = convexTest(schema, modules);
      const playerId = await playerFixture(t);
      const listingGameId = await listingFixture(t, playerId);
      const purchases = [
        { externalTransactionId: 'apple:refund-order-A', tokenFingerprint: '2'.repeat(64) },
        { externalTransactionId: 'apple:refund-order-B', tokenFingerprint: '3'.repeat(64) },
      ];
      for (const purchase of purchases) {
        await t.mutation(internal.store.grantVerifiedPurchase, {
          playerId, platform: 'ios', productId: 'com.sariaraba.app.coins900k', ...purchase,
        });
      }
      const start = Date.now();
      await t.run(async (ctx) => {
        const rightsByPurchase = [];
        for (const purchaseArgs of purchases) {
          const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', purchaseArgs.externalTransactionId)).unique();
          rightsByPurchase.push(await ctx.db.query('promotionEntitlements').withIndex('by_purchase', (q) => q.eq('purchaseId', purchase!._id)).take(3));
        }
        const expiries = [-2, 1, 4, 7].map((hours) => start + hours * 60 * 60 * 1000);
        for (const [index, right] of rightsByPurchase.flat().entries()) {
          await ctx.db.patch(right._id, { status: 'used', listingGameId, usedAt: start - 5 * 60 * 60 * 1000, expiresAt: expiries[index] });
        }
        await ctx.db.insert('promotionEntitlements', {
          playerId, source: 'weekly_mission', durationHours: 3, status: 'used',
          listingGameId, createdAt: start, usedAt: start, expiresAt: start + 10 * 60 * 60 * 1000,
        });
        const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
        await ctx.db.patch(listing!._id, { featuredUntil: start + 10 * 60 * 60 * 1000 });
      });
      await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId: purchases[0].externalTransactionId });
      await t.run(async (ctx) => {
        const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
        expect(listing?.featuredUntil).toBe(start + 9 * 60 * 60 * 1000);
      });
      vi.setSystemTime(start + 2 * 60 * 60 * 1000);
      await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId: purchases[1].externalTransactionId });
      await t.run(async (ctx) => {
        const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
        expect(listing?.featuredUntil).toBe(start + 5 * 60 * 60 * 1000);
        const weekly = await ctx.db.query('promotionEntitlements').withIndex('by_listingGameId_and_expiresAt', (q) => q.eq('listingGameId', listingGameId)).collect();
        expect(weekly.find((right) => right.source === 'weekly_mission')?.adjustedExpiresAt).toBe(start + 5 * 60 * 60 * 1000);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('orders a new promotion after previously shortened rights by use time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const t = convexTest(schema, modules);
      const playerId = await playerFixture(t);
      const listingGameId = await listingFixture(t, playerId);
      const userId = await t.run(async (ctx) => (await ctx.db.get(playerId))!.userId);
      const purchases = ['apple:earlier-refund', 'apple:later-refund'];
      for (const [index, externalTransactionId] of purchases.entries()) {
        await t.mutation(internal.store.grantVerifiedPurchase, {
          playerId, platform: 'ios', productId: 'com.sariaraba.app.coins900k',
          externalTransactionId, tokenFingerprint: String(index + 4).repeat(64),
        });
      }
      const client = t.withIdentity({ subject: userId });
      const start = Date.now();
      await client.mutation(api.ads.usePackageRight, { listingGameId });
      await client.mutation(api.ads.usePackageRight, { listingGameId });
      await client.mutation(api.ads.usePackageRight, { listingGameId });
      await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId: purchases[0] });
      vi.setSystemTime(start + 60 * 60 * 1000);
      await t.run(async (ctx) => {
        await ctx.db.insert('promotionEntitlements', {
          playerId, source: 'weekly_mission', durationHours: 3, status: 'used',
          listingGameId, createdAt: Date.now(), usedAt: Date.now(),
          expiresAt: start + 6 * 60 * 60 * 1000,
        });
        const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
        await ctx.db.patch(listing!._id, { featuredUntil: start + 6 * 60 * 60 * 1000 });
      });
      await t.mutation(internal.store.refundVerifiedPurchase, { externalTransactionId: purchases[1] });
      await t.run(async (ctx) => {
        const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
        const rights = await ctx.db.query('promotionEntitlements').withIndex('by_listingGameId_and_expiresAt', (q) => q.eq('listingGameId', listingGameId)).collect();
        expect(listing?.featuredUntil).toBe(start + 4 * 60 * 60 * 1000);
        expect(rights.find((right) => right.source === 'weekly_mission')?.adjustedExpiresAt).toBe(start + 4 * 60 * 60 * 1000);
      });
    } finally {
      vi.useRealTimers();
    }
  });
});


describe('durable Google finalization', () => {
  async function queuedFixture() {
    const t = convexTest(schema, modules);
    const playerId = await playerFixture(t);
    const externalTransactionId = 'google:durable';
    const args = { playerId, platform: 'android' as const, productId: 'com.sariaraba.app.coins75k',
      externalTransactionId, tokenFingerprint: 'durable', googlePurchaseToken: 'server-only-test-token', serverFinalizationRequired: true };
    await t.mutation(internal.store.grantVerifiedPurchase, args);
    await t.run(async ctx => {
      const job = (await ctx.db.query('storeFinalizationJobs').first())!;
      await ctx.db.patch(job._id, { nextAttemptAt: 0 });
    });
    return { t, playerId, args, externalTransactionId };
  }

  it('leases retries, ignores stale workers, and cleans the secret after success', async () => {
    vi.useFakeTimers();
    try {
      const { t, playerId, args, externalTransactionId } = await queuedFixture();
      await t.mutation(internal.store.grantVerifiedPurchase, args);
      expect(await t.run(ctx => ctx.db.query('storeFinalizationJobs').collect())).toHaveLength(1);
      const first = await t.mutation(internal.store.claimFinalization, { externalTransactionId });
      expect(first?.attempt).toBe(1);
      expect(await t.mutation(internal.store.claimFinalization, { externalTransactionId })).toBeNull();
      await t.mutation(internal.store.finishFinalizationAttempt, { externalTransactionId, attempt: 1, completed: false, permanent: false });
      expect((await t.run(ctx => ctx.db.query('storeFinalizationJobs').first()))?.nextAttemptAt).toBeGreaterThan(Date.now());
      await t.run(async ctx => { const job = (await ctx.db.query('storeFinalizationJobs').first())!; await ctx.db.patch(job._id, { nextAttemptAt: 0 }); });
      expect((await t.mutation(internal.store.claimFinalization, { externalTransactionId }))?.attempt).toBe(2);
      await t.mutation(internal.store.finishFinalizationAttempt, { externalTransactionId, attempt: 1, completed: true, permanent: false });
      expect(await t.run(ctx => ctx.db.query('storeFinalizationJobs').collect())).toHaveLength(1);
      await t.mutation(internal.store.finishFinalizationAttempt, { externalTransactionId, attempt: 2, completed: true, permanent: false });
      expect(await t.run(ctx => ctx.db.query('storeFinalizationJobs').collect())).toHaveLength(0);
      expect((await t.run(ctx => ctx.db.get(playerId)))?.balance).toBe(1_075_000);
      expect((await t.run(ctx => ctx.db.query('storePurchases').first()))?.serverFinalizationStatus).toBe('completed');
    } finally { vi.useRealTimers(); }
  });

  it.each(['refund', 'exhausted', 'expired', 'permanent'] as const)('removes retry secrets on %s', async (reason) => {
    vi.useFakeTimers();
    try {
      const { t, externalTransactionId } = await queuedFixture();
      if (reason === 'refund') {
        await t.mutation(internal.store.processServerRefund, { provider: 'google', eventId: 'refund-job', eventType: 'voided_purchase', externalTransactionId });
      } else if (reason === 'permanent') {
        await t.mutation(internal.store.claimFinalization, { externalTransactionId });
        await t.mutation(internal.store.finishFinalizationAttempt, { externalTransactionId, attempt: 1, completed: false, permanent: true });
      } else {
        await t.run(async ctx => { const job = (await ctx.db.query('storeFinalizationJobs').first())!; await ctx.db.patch(job._id, reason === 'expired' ? { expiresAt: 0 } : { attempts: 8 }); });
        expect(await t.mutation(internal.store.claimFinalization, { externalTransactionId })).toBeNull();
      }
      expect(await t.run(ctx => ctx.db.query('storeFinalizationJobs').collect())).toHaveLength(0);
      const purchase = await t.run(ctx => ctx.db.query('storePurchases').first());
      if (reason !== 'refund') expect(purchase?.serverFinalizationError).toBe(reason === 'permanent' ? 'provider_rejected' : 'retry_exhausted');
    } finally { vi.useRealTimers(); }
  });

  it('does not accept HTTP 409 without confirmed provider consumption', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 409 }))
      .mockResolvedValueOnce(Response.json({ productLineItem: [{ productId: 'sku', productOfferDetails: { consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' } }] }))
      .mockResolvedValueOnce(new Response('', { status: 409 }))
      .mockResolvedValueOnce(Response.json({ productLineItem: [{ productId: 'sku', productOfferDetails: { consumptionState: 'CONSUMPTION_STATE_CONSUMED' } }] }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      expect(await consumeGoogle('sku', 'token', 'access')).toBe(false);
      expect(await consumeGoogle('sku', 'token', 'access')).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it('finishes a queued purchase without an authenticated client session', async () => {
    vi.useFakeTimers();
    try {
      const { t, externalTransactionId, playerId } = await queuedFixture();
      vi.stubEnv('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', JSON.stringify({ client_email: 'test@example.com', private_key: process.env.JWT_PRIVATE_KEY }));
      vi.stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'test-access' }))
        .mockResolvedValueOnce(new Response(null, { status: 204 })));
      await t.action(internal.storeVerification.retryGoogleFinalization, { externalTransactionId });
      expect((await t.run(ctx => ctx.db.query('storePurchases').first()))?.serverFinalizationStatus).toBe('completed');
      expect(await t.run(ctx => ctx.db.query('storeFinalizationJobs').collect())).toHaveLength(0);
      expect((await t.run(ctx => ctx.db.get(playerId)))?.balance).toBe(1_075_000);
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); }
  });
});

it('returns the latest five purchases for the store preview and preserves legacy history', async () => {
  const t = convexTest(schema, modules);
  const playerId = await playerFixture(t);
  const userId = await t.run(async ctx => (await ctx.db.get(playerId))!.userId!);
  const otherId = await playerFixture(t);
  await t.run(async ctx => {
    for (let i = 0; i < 60; i++) await ctx.db.insert('storePurchases', {
      playerId, platform: 'ios', productId: 'coins', externalTransactionId: `tx-${i}`, tokenFingerprint: `fp-${i}`,
      coins: 100, bonusPromotionCount: 0, status: 'granted', verifiedAt: i,
    });
    await ctx.db.insert('storePurchases', { playerId: otherId, platform: 'android', productId: 'private', externalTransactionId: 'other', tokenFingerprint: 'other', coins: 100, bonusPromotionCount: 0, status: 'granted', verifiedAt: 1000 });
  });
  const client = t.withIdentity({ subject: userId });
  const legacy = await client.query(api.store.history, {});
  const preview = await client.query(api.store.history, { previewOnly: true });
  expect(legacy).toHaveLength(50); expect(preview).toEqual(legacy.slice(0, 5));
  expect(preview.map(row => row.verifiedAt)).toEqual([59, 58, 57, 56, 55]);
  await expect(t.query(api.store.history, { previewOnly: true })).rejects.toThrow();
});
