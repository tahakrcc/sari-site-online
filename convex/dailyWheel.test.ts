import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';

import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { AD_WHEEL_REWARDS, DAILY_WHEEL_REWARDS, istanbulDayIndex, nextIstanbulMidnight, wheelRewardIndex } from './dailyWheel';

async function createPlayer(t: ReturnType<typeof convexTest>) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'wheel@example.com' }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player' as const,
    displayName: 'Çark Oyuncusu',
    username: 'cark-oyuncusu',
    avatarInitials: 'ÇO',
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Acemi Satıcı',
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
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: Date.now(),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

afterEach(() => vi.restoreAllMocks());

describe('günlük şans çarkı', () => {
  it('sekiz ödülün açık oranlarını yüzde 100 olacak şekilde dağıtır', () => {
    expect(DAILY_WHEEL_REWARDS).toHaveLength(8);
    expect(DAILY_WHEEL_REWARDS.map((reward) => reward.amount)).toEqual([
      50_000, 75_000, 100_000, 150_000, 250_000, 500_000, 100, 250,
    ]);
    expect(DAILY_WHEEL_REWARDS.map((reward) => reward.chancePercent)).toEqual([
      30, 20, 14, 8, 4, 1, 15, 8,
    ]);
    expect(DAILY_WHEEL_REWARDS.reduce((sum, reward) => sum + reward.chancePercent, 0)).toBe(100);

    const intervalMidpoints = [0.15, 0.40, 0.57, 0.68, 0.74, 0.765, 0.845, 0.96];
    intervalMidpoints.forEach((randomValue, index) => {
      expect(wheelRewardIndex(randomValue)).toBe(index);
    });
    expect(wheelRewardIndex(0.299999)).toBe(0);
    expect(wheelRewardIndex(0.30)).toBe(1);
    expect(wheelRewardIndex(0.999999)).toBe(7);
  });

  it('İstanbul gece yarısında yeni güne geçer', () => {
    const beforeMidnight = Date.parse('2026-09-07T20:59:59.000Z');
    const midnight = Date.parse('2026-09-07T21:00:00.000Z');
    expect(istanbulDayIndex(midnight)).toBe(istanbulDayIndex(beforeMidnight) + 1);
    expect(nextIstanbulMidnight(beforeMidnight)).toBe(midnight);
  });

  it('reklamlı çarkın devredilemeyen XP oranları yüzde 100 eder', () => {
    expect(AD_WHEEL_REWARDS.map((reward) => reward.amount)).toEqual([75, 100, 150, 200, 300, 500, 1_000, 2_000]);
    expect(AD_WHEEL_REWARDS.map((reward) => reward.chancePercent)).toEqual([30, 25, 20, 12, 7, 4, 1, 1]);
    expect(AD_WHEEL_REWARDS.reduce((sum, reward) => sum + reward.chancePercent, 0)).toBe(100);
    expect(AD_WHEEL_REWARDS.every((reward) => reward.kind === 'xp')).toBe(true);
    expect(wheelRewardIndex(0, AD_WHEEL_REWARDS)).toBe(0);
    expect(wheelRewardIndex(0.999999, AD_WHEEL_REWARDS)).toBe(7);
  });

  it('ücretsiz dönüşten sonra doğrulanmış reklamı yalnız bir kez ödüllendirir', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const t = convexTest(schema, modules);
    const player = await createPlayer(t);
    await expect(player.client.mutation(api.dailyWheel.createAdIntent, {})).rejects.toThrow('Önce ücretsiz');
    await player.client.mutation(api.dailyWheel.spin, {});
    const intent = await player.client.mutation(api.dailyWheel.createAdIntent, {});
    const callback = { nonce: intent.nonce, accountToken: intent.accountToken, providerTransactionId: 'wheel-test-transaction', callbackTimestamp: Date.now() };
    expect(await t.mutation(internal.dailyWheel.grantAdSpin, callback)).toMatchObject({ duplicate: false });
    expect(await t.mutation(internal.dailyWheel.grantAdSpin, callback)).toMatchObject({ duplicate: true });
    const updated = await t.run((ctx) => ctx.db.get(player.playerId));
    expect(updated?.xp).toBe(75);
    expect(updated?.balance).toBe(1_050_000);
    const status = await player.client.query(api.dailyWheel.status, { refreshDay: istanbulDayIndex(Date.now()) });
    expect(status).toMatchObject({ canSpin: false, canAdSpin: false, adRewardIndex: 0 });
    await expect(player.client.mutation(api.dailyWheel.createAdIntent, {})).rejects.toThrow('Bugünkü reklamlı');
    await expect(t.mutation(internal.dailyWheel.grantAdSpin, { ...callback, providerTransactionId: 'another-transaction' })).rejects.toThrow();
  });

  it('başka hesaptan gelen reklamı reddeder', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const t = convexTest(schema, modules);
    const player = await createPlayer(t);
    await player.client.mutation(api.dailyWheel.spin, {});
    const intent = await player.client.mutation(api.dailyWheel.createAdIntent, {});
    await expect(t.mutation(internal.dailyWheel.grantAdSpin, { nonce: intent.nonce, accountToken: 'wrong-account', providerTransactionId: 'wrong-account-transaction', callbackTimestamp: Date.now() })).rejects.toThrow('Reklam hesabı eşleşmiyor');
    expect((await t.run((ctx) => ctx.db.get(player.playerId)))?.xp).toBe(0);
  });

  it('ödülü hesaba ekler ve aynı gün ikinci dönüşü engeller', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const t = convexTest(schema, modules);
    const player = await createPlayer(t);

    const result = await player.client.mutation(api.dailyWheel.spin, {});
    expect(result.reward).toEqual(DAILY_WHEEL_REWARDS[0]);
    const updated = await t.run((ctx) => ctx.db.get(player.playerId));
    expect(updated?.balance).toBe(1_050_000);
    await expect(player.client.mutation(api.dailyWheel.spin, {})).rejects.toThrow('Bugünkü çark hakkını kullandın');
  });
});
