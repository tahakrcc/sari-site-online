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


describe('satın almaya bağlı rehber', () => {
  async function seedMarket(t: Awaited<ReturnType<typeof createPlayer>>['t'], id: string, price: number, category = 'automobile') {
    return t.run(async ctx => {
      const vehicleId = await ctx.db.insert('vehicles', {
        gameId: `V-${id}`, brand: 'Test', model: id, trim: 'Standart', year: 2025, mileage: 1000,
        color: 'Beyaz', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: price, lastSalePrice: price, rarity: 'standard', ownerType: 'system',
        ownerId: 'system-market', ownerName: 'Sistem', ownershipHistory: [], createdAt: Date.now(),
        availabilityVersion: 1, availability: { activeListingGameId: id, hasUnrepairedDamage: false, partsOnly: false, hasScrapHistory: false, updatedAt: Date.now() },
      });
      const listingId = await ctx.db.insert('listings', {
        gameId: id, vehicleGameId: `V-${id}`, brand: 'Test', model: id, trim: 'Standart',
        year: 2025, mileage: 1000, price, category, location: 'İstanbul', sellerType: 'system',
        sellerId: 'system-market', sellerName: 'Sistem', sellerRating: 5, status: 'active',
        fuel: 'Benzin', transmission: 'Otomatik', color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
      return { vehicleId, listingId };
    });
  }
  test('uygun kategorideki en ucuz aktif sistem aracını önerir; satılınca öneriyi değiştirir', async () => {
    const { t, client } = await createPlayer();
    await seedMarket(t, 'EXPENSIVE', 2_000_000);
    await seedMarket(t, 'BOAT', 20_000, 'boat');
    await seedMarket(t, 'CAR', 700_000);
    const cheap = await seedMarket(t, 'MOTOR', 200_000, 'motorcycle');
    expect(await client.query(api.tutorial.context, {})).toMatchObject({ vehicleId: null, recommendation: { id: 'MOTOR' } });
    await t.run(ctx => ctx.db.patch(cheap.listingId, { status: 'closed' }));
    expect(await client.query(api.tutorial.context, {})).toMatchObject({ recommendation: { id: 'CAR' } });
  });
  test('önerilmeyen başka bir aracı satın almak da satış rehberini açar', async () => {
    const { t, client, playerId } = await createPlayer();
    await seedMarket(t, 'RECOMMENDED', 200_000);
    await seedMarket(t, 'OTHER', 400_000);
    await client.mutation(api.players.setTutorialMode, { mode: 'guided' });
    await client.mutation(api.purchases.purchaseListing, { listingGameId: 'OTHER' });
    expect(await client.query(api.tutorial.context, {})).toMatchObject({ vehicleId: 'V-OTHER', recommendation: null });
    const photo = await t.run(async ctx => {
      const storageId = await ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' }));
      await ctx.db.insert('listingMediaUploads', { playerId, storageId, contentType: 'image/jpeg', size: 5, createdAt: Date.now() });
      return storageId;
    });
    await expect(client.mutation(api.listings.create, { vehicleGameId: 'V-OTHER', price: 500_000, location: 'İstanbul' })).rejects.toThrow();
    expect((await t.run(ctx => ctx.db.get(playerId)))?.tutorialCompletedSteps).not.toContain('onboarding.publish');
    await client.mutation(api.listings.create, { vehicleGameId: 'V-OTHER', price: 500_000, location: 'İstanbul', mediaStorageIds: [photo] });
    expect((await t.run(ctx => ctx.db.get(playerId)))?.tutorialCompletedSteps).toContain('onboarding.publish');

  });
  test('bakiye yetmiyorsa öneri yoktur ve başarısız alış satış aşamasını açmaz', async () => {
    const { t, client } = await createPlayer();
    await seedMarket(t, 'EXPENSIVE', 2_000_000);
    await expect(client.mutation(api.purchases.purchaseListing, { listingGameId: 'EXPENSIVE' })).rejects.toThrow();
    expect(await client.query(api.tutorial.context, {})).toMatchObject({ vehicleId: null, recommendation: null });
  });
  test('istemci yayınlandı adımını sahte olarak tamamlayamaz', async () => {
    const { t, client, playerId } = await createPlayer();
    await client.mutation(api.players.setTutorialMode, { mode: 'guided' });
    await client.mutation(api.players.completeTutorialStep, { stepId: 'onboarding.publish' });
    expect((await t.run(ctx => ctx.db.get(playerId)))?.tutorialCompletedSteps).not.toContain('onboarding.publish');
  });
});
