import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { TUTORIAL_CHOICE, TUTORIAL_VERSION } from '../shared/tutorial';

const modules = import.meta.glob('./**/*.*s');

async function createPlayer() {
  const t = convexTest(schema, modules);
  const userId = await t.run(async (ctx) => ctx.db.insert('users', { email: 'tutorial-user' }));
  const playerId = await t.run(async (ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: 'Rehber Oyuncusu',
    username: 'tutorial-user',
    avatarInitials: 'RO',
    avatarStyle: 'driver',
    unlockedAvatarStyles: ['driver'],
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni',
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
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    locale: 'tr',
    tutorialVersion: 1,
    tutorialCompletedSteps: ['legacy.page.step'],
    createdAt: Date.now(),
  }));
  return { t, playerId, client: t.withIdentity({ subject: userId }) };
}

describe('kısa başlangıç rehberi', () => {
  test('rehber tercihini tek mutasyonda kaydeder', async () => {
    const { t, playerId, client } = await createPlayer();

    await client.mutation(api.players.setTutorialMode, { mode: 'guided' });

    const player = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(player?.tutorialVersion).toBe(TUTORIAL_VERSION);
    expect(player?.tutorialCompletedSteps).toEqual([TUTORIAL_CHOICE.guided]);
  });

  test('rehbersiz seçimi ve yeniden başlatma tutarlı çalışır', async () => {
    const { t, playerId, client } = await createPlayer();

    await client.mutation(api.players.setTutorialMode, { mode: 'skipped' });
    let player = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(player?.tutorialCompletedSteps).toEqual([TUTORIAL_CHOICE.skipped]);

    await client.mutation(api.players.resetTutorial, {});
    player = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(player?.tutorialVersion).toBe(TUTORIAL_VERSION);
    expect(player?.tutorialCompletedSteps).toEqual([]);
  });
});

