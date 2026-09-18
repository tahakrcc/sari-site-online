/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { internal } from './_generated/api';
import schema from './schema';
import { STORE_PRODUCTS, storeProductById } from '../shared/storeProducts';
import { Environment } from '@apple/app-store-server-library';
import { APPLE_VERIFICATION_TARGETS, assertAppleTransactionFields, assertGooglePurchaseFields, createAppleVerifier } from './storeVerification';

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
});
