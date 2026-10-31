import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { levelUpBonus } from './lib/leveling';

const modules = import.meta.glob('./**/*.*s');

async function createPlayer() {
  const t = convexTest(schema, modules);
  const userId = await t.run(async (ctx) => ctx.db.insert('users', { email: 'feedback-user@example.com' }));
  const playerId = await t.run(async (ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: 'Geri Bildirim Oyuncusu',
    username: 'feedback-user',
    avatarInitials: 'GB',
    avatarStyle: 'driver',
    unlockedAvatarStyles: ['driver'],
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Acemi Satıcı',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 1,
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
    locale: 'tr',
    createdAt: Date.now(),
  }));
  return { t, playerId, client: t.withIdentity({ subject: userId }) };
}

async function createAdmin() {
  const created = await createPlayer();
  await created.t.run((ctx) => ctx.db.patch(created.playerId, { role: 'admin', username: 'admin_tk' }));
  return created;
}

describe('oyun içi geri bildirim ödülü', () => {
  test('ilk gönderimde ödülü atomik verir ve tekrarında ödeme yapmaz', async () => {
    const { t, playerId, client } = await createPlayer();
    expect(await client.query(api.appFeedback.status, {})).toEqual({ submitted: false, rewardedAt: null });

    const first = await client.mutation(api.appFeedback.submit, {
      rating: 4,
      category: 'market',
      comment: 'Piyasa hareketleri daha görünür olabilir.',
      appVersion: '1.0.6',
    });
    expect(first).toMatchObject({ rewarded: true, cash: 250_000, xp: 50 });

    const afterFirst = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(afterFirst?.xp).toBe(50);
    expect(afterFirst?.balance).toBe(1_000_000 + 250_000 + levelUpBonus(1, afterFirst?.level ?? 1));

    const second = await client.mutation(api.appFeedback.submit, {
      rating: 5,
      category: 'gameplay',
    });
    expect(second).toMatchObject({ rewarded: false, cash: 0, xp: 0, rewardedAt: first.rewardedAt });
    expect((await t.run(async (ctx) => ctx.db.get(playerId)))?.balance).toBe(afterFirst?.balance);
    expect(await client.query(api.appFeedback.status, {})).toEqual({ submitted: true, rewardedAt: first.rewardedAt });
  });

  test('geçersiz puanı reddeder ve kayıt oluşturmaz', async () => {
    const { t, playerId, client } = await createPlayer();
    await expect(client.mutation(api.appFeedback.submit, { rating: 6, category: 'design' })).rejects.toThrow('1 ile 5');
    const rows = await t.run(async (ctx) => ctx.db.query('appFeedback').withIndex('by_playerId', (q) => q.eq('playerId', playerId)).collect());
    expect(rows).toHaveLength(0);
  });

  test('sınırsız ekonomili yöneticiye yalnızca XP verdiğini doğru bildirir', async () => {
    const { t, playerId, client } = await createAdmin();
    const result = await client.mutation(api.appFeedback.submit, {
      rating: 5,
      category: 'gameplay',
    });
    expect(result).toMatchObject({ rewarded: true, cash: 0, xp: 50 });
    expect(await t.run((ctx) => ctx.db.get(playerId))).toMatchObject({ balance: 1_000_000, xp: 50 });
    const notifications = await t.run((ctx) => ctx.db.query('notifications').collect());
    expect(notifications.find((item) => item.type === 'app_feedback_reward')?.message)
      .toBe('Oyunu geliştirmemize yardım ettiğin için +50 XP hesabına eklendi.');
  });
});
