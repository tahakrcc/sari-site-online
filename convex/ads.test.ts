/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';
import { MAX_REWARDED_ADS_PER_DAY, PROMOTION_DURATION_MS } from '../shared/promotionConfig';
import { validateSsvFields } from './admobSsv';
import { UNLIMITED_PROMOTION_RIGHTS } from '../shared/economyPrivileges';

const modules = import.meta.glob('./**/*.*s');

async function fixture(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email: 'ads@example.com' });
    const accountToken = crypto.randomUUID();
    const playerId = await ctx.db.insert('players', {
      userId, role: 'player', displayName: 'Ads Player', username: 'ads_player', avatarInitials: 'AP', city: 'İstanbul', balance: 1_000_000,
      xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], iapAccountToken: accountToken, createdAt: Date.now(),
    });
    const listingGameId = 'listing-ad-test';
    await ctx.db.insert('listings', {
      gameId: listingGameId, vehicleGameId: 'vehicle-ad-test', brand: 'Test', model: 'Car', trim: 'Base', year: 2025, mileage: 0,
      price: 1_000_000, location: 'İstanbul', sellerType: 'player', sellerId: playerId, sellerName: 'Ads Player', sellerRating: 5,
      status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
    });
    // Üretim mutation'ları aktif ilanla aynı transaction içinde bu özeti de
    // günceller; doğrudan test fixture yazımı aynı invarianta uymalı.
    await ctx.db.insert('marketAggregations', { brand: 'Test', model: 'Car', category: 'automobile', count: 1, categoryCounts: { automobile: 1 }, categoryCountsReady: true });
    const nonce = crypto.randomUUID();
    const dayKey = new Date().toISOString().slice(0, 10);
    await ctx.db.insert('adRewardIntents', { playerId, listingGameId, nonce, dayKey, expiresAt: Date.now() + 60_000 });
    return { userId, playerId, listingGameId, nonce, accountToken, dayKey };
  });
}

describe('rewarded ad promotions', () => {
  it('resumes the same pending promotion without creating another ad request', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    const client = t.withIdentity({ subject: data.userId });
    expect(await client.query(api.ads.pendingIntent, { listingGameId: data.listingGameId })).toMatchObject({ nonce: data.nonce });
    expect(await client.mutation(api.ads.createRewardIntent, { listingGameId: data.listingGameId })).toMatchObject({ nonce: data.nonce, resumed: true });
    await client.mutation(api.ads.cancelRewardIntent, { nonce: data.nonce });
    expect(await client.query(api.ads.pendingIntent, { listingGameId: data.listingGameId })).toBeNull();
    expect(await client.mutation(api.ads.createRewardIntent, { listingGameId: data.listingGameId })).toMatchObject({ resumed: false });
  });

  it('counts live reservations after many expired records and releases a cancelled reservation', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    const client = t.withIdentity({ subject: data.userId });
    await client.mutation(api.ads.cancelRewardIntent, { nonce: data.nonce });
    await t.run(async ctx => {
      for (let i = 0; i < 10; i++) await ctx.db.insert('adRewardIntents', { playerId: data.playerId, listingGameId: 'old', nonce: `old-${i}`, dayKey: data.dayKey, expiresAt: Date.now() - 1 });
      for (let i = 0; i < MAX_REWARDED_ADS_PER_DAY; i++) await ctx.db.insert('adRewardIntents', { playerId: data.playerId, listingGameId: `other-${i}`, nonce: `live-${i}`, dayKey: data.dayKey, expiresAt: Date.now() + 60_000 });
    });
    await expect(client.mutation(api.ads.createRewardIntent, { listingGameId: data.listingGameId })).rejects.toThrow('reklam hakkını');
    await client.mutation(api.ads.cancelRewardIntent, { nonce: 'live-0' });
    expect(await client.mutation(api.ads.createRewardIntent, { listingGameId: data.listingGameId })).toMatchObject({ resumed: false });
  });

  it('does not resume a completed promotion', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    const client = t.withIdentity({ subject: data.userId });
    await t.mutation(internal.ads.grantSsvReward, { nonce: data.nonce, accountToken: data.accountToken, providerTransactionId: 'resume-test', callbackTimestamp: Date.now() });
    expect(await client.query(api.ads.pendingIntent, { listingGameId: data.listingGameId })).toBeNull();
    expect(await client.mutation(api.ads.createRewardIntent, { listingGameId: data.listingGameId })).toMatchObject({ resumed: false });
  });

  it('repairs multiple pages without double counting a repeated page', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 105; i++) await ctx.db.insert('promotionEntitlements', {
        playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: i,
      });
    });
    const repair = internal.migrations.backfillCommonCounters.repairPromotionBalances;
    const first = await t.mutation(repair, { cursor: null });
    expect(first.done).toBe(false);
    expect(first.repaired).toBe(100);
    expect((await t.mutation(repair, { cursor: null })).repaired).toBe(0);
    const client = t.withIdentity({ subject: data.userId });
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    const last = await t.mutation(repair, { cursor: first.continueCursor });
    expect(last.done).toBe(true);
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(104);
  });

  it('allows only one concurrent consumption when one token remains', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('promotionEntitlements', { playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', balanceCounted: true, createdAt: Date.now() });
      await ctx.db.insert('promotionEntitlementBalances', { playerId: data.playerId, availableCount: 1, updatedAt: Date.now() });
    });
    const client = t.withIdentity({ subject: data.userId });
    const results = await Promise.allSettled([1, 2].map(() => client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId })));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(0);
  });

  it('gives the admin portal owner unlimited promotion rights without creating or consuming tokens', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(data.playerId, { role: 'owner', username: 'tahakaraca' });
    });
    const client = t.withIdentity({ subject: data.userId });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(UNLIMITED_PROMOTION_RIGHTS);
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(UNLIMITED_PROMOTION_RIGHTS);
    await t.run(async (ctx) => {
      expect(await ctx.db.query('promotionEntitlements').collect()).toHaveLength(0);
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', data.listingGameId)).unique();
      expect(listing?.featuredUntil).toBeGreaterThan(Date.now() + PROMOTION_DURATION_MS);
    });
  });
  it('repairs legacy balances once and consumes each real right exactly once', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 3; i++) {
        await ctx.db.insert('promotionEntitlements', { playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: i, ...(i === 2 ? { balanceCounted: true } : {}) });
      }
      await ctx.db.insert('promotionEntitlementBalances', { playerId: data.playerId, availableCount: 1, updatedAt: Date.now() });
    });
    const client = t.withIdentity({ subject: data.userId });
    // Reproduce the old counter remaining at one while a legacy right is used.
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(1);
    const repair = internal.migrations.backfillCommonCounters.repairPromotionBalances;
    await t.mutation(repair, { cursor: null });
    await t.mutation(repair, { cursor: null });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(2);
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(1);
    await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect((await client.query(api.ads.status, {})).availablePackageRights).toBe(0);
    await expect(client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId })).rejects.toThrow('jetonunuz yok');
    await expect(t.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId })).rejects.toThrow();
  });
  it('keeps the daily ad limit at two even when a legacy allowance exists', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('adRewardAllowances', { playerId: data.playerId, dayKey: data.dayKey, bonusSlots: 4, updatedAt: Date.now() });
    });
    const status = await t.withIdentity({ subject: data.userId }).query(api.ads.status, {});
    expect(status).toMatchObject({ usedToday: 0, dailyLimit: MAX_REWARDED_ADS_PER_DAY, remainingToday: MAX_REWARDED_ADS_PER_DAY });
  });

  it('validateSsvFields doğru parametreleri ayrıştırır', () => {
    const config = { adUnitIds: ['ad-123'], rewardItem: 'Boost', rewardAmount: '1' };
    const valid = new URLSearchParams('custom_data=nonce123456789012345678901234567890123456789012345678901234567890123&user_id=usr123456789012345678901234567890123456789012345678901234567890123&transaction_id=tx-1&timestamp=1690000000&ad_unit=ad-123&reward_item=Boost&reward_amount=1');
    expect(validateSsvFields(valid, config).transactionId).toBe('tx-1');

    const wrongUnit = new URLSearchParams('custom_data=nonce123456789012345678901234567890123456789012345678901234567890123&user_id=usr123456789012345678901234567890123456789012345678901234567890123&transaction_id=tx-1&timestamp=1690000000&ad_unit=wrong&reward_item=Boost&reward_amount=1');
    expect(() => validateSsvFields(wrongUnit, config)).toThrow('reward_mismatch');

    const wrongReward = new URLSearchParams('custom_data=nonce123456789012345678901234567890123456789012345678901234567890123&user_id=usr123456789012345678901234567890123456789012345678901234567890123&transaction_id=tx-1&timestamp=1690000000&ad_unit=ad-123&reward_item=Coins&reward_amount=1');
    expect(() => validateSsvFields(wrongReward, config)).toThrow('reward_mismatch');

    const duplicate = new URLSearchParams('custom_data=nonce123456789012345678901234567890123456789012345678901234567890123&custom_data=n2&user_id=usr123456789012345678901234567890123456789012345678901234567890123&transaction_id=tx-1&timestamp=1690000000&ad_unit=ad-123&reward_item=Boost&reward_amount=1');
    expect(() => validateSsvFields(duplicate, config)).toThrow('invalid_fields');
  });

  it('accepts Google SSV numeric unit IDs for both platforms and rejects SDK-formatted config', () => {
    const config = { adUnitIds: ['4462016381', '5496886131'], rewardItem: 'Reward', rewardAmount: '1' };
    for (const adUnit of config.adUnitIds) {
      const params = new URLSearchParams({ custom_data: 'intent-nonce', user_id: 'account-token', transaction_id: 'tx-ssv', timestamp: '1788500000000', ad_unit: adUnit, reward_item: 'Reward', reward_amount: '1' });
      expect(validateSsvFields(params, config).transactionId).toBe('tx-ssv');
      expect(() => validateSsvFields(params, { ...config, adUnitIds: [`ca-app-pub-3443283070030283/${adUnit}`] })).toThrow('reward_mismatch');
    }
  });
  it('grants exactly three hours only after the internal SSV grant', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    const before = Date.now();
    const result = await t.mutation(internal.ads.grantSsvReward, {
      nonce: data.nonce, accountToken: data.accountToken, providerTransactionId: 'admob-transaction-1', callbackTimestamp: Date.now(),
    });
    expect(result.duplicate).toBe(false);
    expect(result.expiresAt).toBeGreaterThanOrEqual(before + PROMOTION_DURATION_MS);
    const promoted = await t.query(api.listings.listActivePromoted, {});
    expect(promoted.map((listing) => listing.id)).toContain(data.listingGameId);
    expect(await t.query(api.listings.activeFilteredCount, { category: 'automobile' })).toBe(1);
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', data.listingGameId)).unique();
      expect(listing?.featuredUntil).toBe(result.expiresAt);
      expect(await ctx.db.query('adRewardTransactions').collect()).toHaveLength(1);
      expect(await ctx.db.query('promotionEntitlements').collect()).toHaveLength(1);
    });
  });

  it('is idempotent for a repeated provider transaction', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    const args = { nonce: data.nonce, accountToken: data.accountToken, providerTransactionId: 'admob-duplicate', callbackTimestamp: Date.now() };
    await t.mutation(internal.ads.grantSsvReward, args);
    const duplicate = await t.mutation(internal.ads.grantSsvReward, args);
    expect(duplicate.duplicate).toBe(true);
    await t.run(async (ctx) => { expect(await ctx.db.query('adRewardTransactions').collect()).toHaveLength(1); });
  });

  it('rejects account mismatches and the third daily reward', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await expect(t.mutation(internal.ads.grantSsvReward, {
      nonce: data.nonce, accountToken: 'wrong-account', providerTransactionId: 'admob-wrong', callbackTimestamp: Date.now(),
    })).rejects.toThrow('eşleşmiyor');
    await t.run(async (ctx) => {
      for (let index = 0; index < MAX_REWARDED_ADS_PER_DAY; index += 1) {
        const intentId = await ctx.db.insert('adRewardIntents', { playerId: data.playerId, listingGameId: data.listingGameId, nonce: `used-${index}`, dayKey: data.dayKey, expiresAt: Date.now() + 60_000, completedAt: Date.now() });
        await ctx.db.insert('adRewardTransactions', { playerId: data.playerId, intentId, providerTransactionId: `used-transaction-${index}`, dayKey: data.dayKey, verifiedAt: Date.now() });
      }
    });
    await expect(t.mutation(internal.ads.grantSsvReward, {
      nonce: data.nonce, accountToken: data.accountToken, providerTransactionId: 'admob-third', callbackTimestamp: Date.now(),
    })).rejects.toThrow('sınırı');
  });

  it('stacks purchased promotion rights without spending game money', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('promotionEntitlements', { playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: Date.now() });
      await ctx.db.insert('promotionEntitlements', { playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: Date.now() + 1 });
    });
    const client = t.withIdentity({ subject: data.userId });
    const before = Date.now();
    const result = await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect(result.expiresAt).toBeGreaterThanOrEqual(before + PROMOTION_DURATION_MS);
    const second = await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    expect(second.expiresAt).toBe(result.expiresAt + PROMOTION_DURATION_MS);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(data.playerId))?.balance).toBe(1_000_000);
      const rights = await ctx.db.query('promotionEntitlements').collect();
      expect(rights).toHaveLength(2);
      expect(rights.every((right) => right.status === 'used')).toBe(true);
    });
  });

  it('adds an ad promotion after a package promotion on the same listing', async () => {
    const t = convexTest(schema, modules);
    const data = await fixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert('promotionEntitlements', { playerId: data.playerId, source: 'iap', durationHours: 3, status: 'available', createdAt: Date.now() });
    });
    const client = t.withIdentity({ subject: data.userId });
    const packageResult = await client.mutation(api.ads.usePackageRight, { listingGameId: data.listingGameId });
    const adResult = await t.mutation(internal.ads.grantSsvReward, {
      nonce: data.nonce,
      accountToken: data.accountToken,
      providerTransactionId: 'admob-after-package',
      callbackTimestamp: Date.now(),
    });
    expect(adResult.expiresAt).toBe(packageResult.expiresAt + PROMOTION_DURATION_MS);
  });
});
it('only the local backend can finish a sample ad and repeated completion adds no extra hours', async () => {
  const t = convexTest(schema, modules); const data = await fixture(t);
  const client = t.withIdentity({ subject: data.userId }); const old = process.env.CONVEX_CLOUD_URL;
  try {
    process.env.CONVEX_CLOUD_URL = 'https://prod.convex.cloud';
    await expect(client.mutation(api.ads.completeLocalTestReward, { nonce: data.nonce })).rejects.toThrow('yalnızca yerel');
    process.env.CONVEX_CLOUD_URL = 'http://127.0.0.1:3210';
    const first = await client.mutation(api.ads.completeLocalTestReward, { nonce: data.nonce });
    const repeated = await client.mutation(api.ads.completeLocalTestReward, { nonce: data.nonce });
    expect(first.duplicate).toBe(false); expect(repeated).toEqual({ ...first, duplicate: true });
    expect((await client.query(api.ads.status, {})).usedToday).toBe(1);
  } finally { if (old === undefined) delete process.env.CONVEX_CLOUD_URL; else process.env.CONVEX_CLOUD_URL = old; }
});
