import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { api } from './_generated/api';
import { modules } from './test.setup';
import { DAILY_REWARDS, dayIndexFromRefreshKey } from './dailyReward';

async function createPlayer(t: ReturnType<typeof convexTest>, suffix: string, balance: number) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${suffix}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player' as const,
    displayName: suffix,
    username: suffix.toLocaleLowerCase('en-US'),
    avatarInitials: suffix.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance,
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
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

describe('günlük ödül', () => {
  // Ürün kararı: günlük ödül bütün oyuncularda eşittir. Bakiyeye göre azaltan
  // bir kural bir kez kaldırıldı; bu test sessizce geri gelmesini engeller.
  it('yüksek bakiyeli oyuncuya da tam tutarı verir', async () => {
    const t = convexTest(schema, modules);
    const rich = await createPlayer(t, 'Zengin', 500_000_000);
    const poor = await createPlayer(t, 'Yeni', 100_000);

    const richClaim = await rich.client.mutation(api.dailyReward.claim, {});
    const poorClaim = await poor.client.mutation(api.dailyReward.claim, {});

    expect(richClaim.cash).toBe(DAILY_REWARDS[0].cash);
    expect(richClaim.cash).toBe(poorClaim.cash);

    const richPlayer = await t.run((ctx) => ctx.db.get(rich.playerId));
    expect(richPlayer!.balance).toBe(500_000_000 + DAILY_REWARDS[0].cash);
  });

  it('ödül takvimini bakiyeden bağımsız gösterir', async () => {
    const t = convexTest(schema, modules);
    const rich = await createPlayer(t, 'Zengin2', 500_000_000);
    const status = await rich.client.query(api.dailyReward.status, { refreshKey: new Date().toISOString().slice(0, 10) });
    expect(status!.rewards.map((reward) => reward.cash)).toEqual(DAILY_REWARDS.map((reward) => reward.cash));
  });

  it('aynı gün ikinci kez alınamaz', async () => {
    const t = convexTest(schema, modules);
    const player = await createPlayer(t, 'Tekrar', 1_000);
    await player.client.mutation(api.dailyReward.claim, {});
    await expect(player.client.mutation(api.dailyReward.claim, {})).rejects.toThrow('zaten aldın');
  });

  it('yenileme anahtarını UTC takvim gününe çevirir', () => {
    expect(dayIndexFromRefreshKey('2026-08-26') + 1).toBe(dayIndexFromRefreshKey('2026-08-27'));
    expect(() => dayIndexFromRefreshKey('26-08-2026')).toThrow('Geçersiz');
  });
});
