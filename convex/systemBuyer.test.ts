/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

const NOW = 1_800_000_000_000;
const playerDefaults = {
  role: 'player' as const, avatarInitials: 'SA', city: 'Adana', balance: 100_000,
  xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 5, reputationReviewCount: 0,
  purchaseCount: 1, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
  followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
  unlockedProfileFrames: ['standard'], showcaseVehicleIds: [],
};

async function setup(options: { username?: string; ageMinutes?: number; enabled?: boolean;
  dryRun?: boolean; price?: number; enabledAt?: number; legacyScanStartedAt?: number | null; probabilities?: number[] } = {}) {
  const username = options.username ?? 'seller';
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    const sellerId = await ctx.db.insert('players', {
      ...playerDefaults, userId, username, displayName: username, createdAt: NOW,
    });
    await ctx.db.insert('vehicles', {
      gameId: `CAR-${username}`, brand: 'Test', model: 'Sedan', trim: 'Prime', year: 2024, mileage: 10_000,
      color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1_000_000,
      lastSalePrice: 600_000, rarity: 'standard', ownerType: 'player', ownerId: sellerId, ownerName: username,
      ownershipHistory: [], createdAt: NOW,
    });
    await ctx.db.insert('vehicleConditions', {
      vehicleGameId: `CAR-${username}`, enginePercent: 90, transmissionPercent: 90, bodyPercent: 90,
      overallPercent: 90, paintedParts: [], replacedParts: [], damageRecord: 0,
      airbagStatus: 'original', mileageVerified: true,
    });
    await ctx.db.insert('listings', {
      gameId: `LIST-${username}`, vehicleGameId: `CAR-${username}`, brand: 'Test', model: 'Sedan', trim: 'Prime',
      year: 2024, mileage: 10_000, price: options.price ?? 800_000, location: 'Adana', sellerType: 'player',
      sellerId, sellerName: username, sellerRating: 5, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
      color: 'white', postedAtLabel: 'Bugün', publishedAt: NOW - (options.ageMinutes ?? 300) * 60_000,
    });
    await ctx.db.insert('systemBuyerSettings', {
      key: 'default', enabled: options.enabled ?? true, enabledAt: options.enabledAt ?? NOW - 8 * 3600_000,
      ...(options.legacyScanStartedAt === null ? {} : { legacyScanStartedAt: options.legacyScanStartedAt ?? NOW - 8 * 3600_000 }),
      dryRun: options.dryRun ?? false, stageProbabilities: options.probabilities ?? [100, 100, 100, 100],
      minimumAgeMinutes: 120, purchaseProbabilityPercent: 100, maximumAskPercent: 85,
      dailyMaximum: 2, dailyBudget: 5_000_000, resaleDelayMinutes: 30,
      directPurchaseEnabled: true, offerEnabled: false, offerMaximumAskPercent: 105,
      offerProbabilityPercent: 0, notifyOnOffer: false, reservedBudget: 0, reservedCount: 0,
      dayKey: '', boughtToday: 0, spentToday: 0, updatedAt: NOW,
    });
    return { sellerId, userId };
  });
  const state = () => t.run(async ctx => ({
    listing: await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', `LIST-${username}`)).unique(),
    decision: await ctx.db.query('systemBuyerDecisions').withIndex('by_listingGameId', q => q.eq('listingGameId', `LIST-${username}`)).unique(),
    transactions: await ctx.db.query('transactions').take(5),
    seller: await ctx.db.get(ids.sellerId),
  }));
  return { t, state, userId: ids.userId };
}

describe('Sistem Alıcısı aşamalı alım', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());

  test('kapalı bot ve 30 dakikadan genç ilan işlem üretmez', async () => {
    const closed = await setup({ enabled: false });
    expect(await closed.t.mutation(internal.systemBuyer.tick, {})).toEqual({ scanned: 0, bought: 0 });
    const fresh = await setup({ ageMinutes: 29 });
    expect((await fresh.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await fresh.state()).transactions).toHaveLength(0);
  });

  test('aynı basamakta tek karar verir, sonraki basamakta tekrar değerlendirir', async () => {
    const { t, state } = await setup({ ageMinutes: 30, probabilities: [0, 100, 100, 100] });
    await t.mutation(internal.systemBuyer.tick, {});
    await t.mutation(internal.systemBuyer.tick, {});
    expect((await state()).decision?.attemptedStages).toEqual([0]);
    expect((await state()).transactions).toHaveLength(0);
    vi.advanceTimersByTime(15 * 60_000);
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await state()).transactions).toHaveLength(1);
  });

  test('5. saatte uygun aracı bir kez alır; otomatik yeniden listelemez', async () => {
    const { t, state } = await setup({ ageMinutes: 300, probabilities: [0, 0, 0, 0] });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    const result = await state();
    expect(result.seller?.balance).toBe(900_000);
    expect(result.listing?.status).toBe('closed');
    expect(result.decision?.status).toBe('bought');
    expect(result.transactions).toHaveLength(1);
    expect(result.decision?.resaleAt).toBeUndefined();
  });

  test('deneme modu ekonomik kayıt üretmez; canlı moda geçince aynı basamağı değerlendirebilir', async () => {
    const { t, state } = await setup({ ageMinutes: 45, dryRun: true });
    await t.mutation(internal.systemBuyer.tick, {});
    expect((await state()).transactions).toHaveLength(0);
    expect((await state()).decision?.status).toBe('watching');
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { dryRun: false });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
  });

  test('fiyat sınırı dışındaki SKU manuel incelemede kalır; bot teklif yollamaz', async () => {
    const { t, state } = await setup({ price: 900_000 });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await state()).decision).toMatchObject({ status: 'manual_review', price: 900_000 });
    expect((await state()).transactions).toHaveLength(0);
  });

  test('yönetici piyasanın %115 ine kadar doğrudan alım yapabilir', async () => {
    const { t, state } = await setup({ price: 1_100_000, ageMinutes: 300 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 115, offerMaximumAskPercent: 125 });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await state()).transactions).toHaveLength(1);
    expect((await state()).decision?.status).toBe('bought');
  });

  test('düşük fiyatlı araçlara ek yüzde uygulanır, eşik üstündeki araçlara uygulanmaz', async () => {
    const eligible = await setup({ username: 'cheap', price: 950_000, ageMinutes: 300 });
    await eligible.t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 85, affordableMarketValueLimit: 1_000_000,
        affordableExtraPercent: 15 });
    });
    expect((await eligible.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);

    const expensive = await setup({ username: 'expensive', price: 950_000, ageMinutes: 300 });
    await expensive.t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 85, affordableMarketValueLimit: 900_000,
        affordableExtraPercent: 15 });
    });
    expect((await expensive.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await expensive.state()).decision?.status).toBe('manual_review');
  });

  test('doğrudan alım yüzdesine giren yıpranmış ve sistemden alınmış araçlar değerlendirilir', async () => {
    const affordable = await setup({ username: 'worn', price: 950_000, ageMinutes: 300 });
    await affordable.t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 135, affordableMarketValueLimit: 1_000_000,
        affordableExtraPercent: 15 });
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'CAR-worn')).unique();
      await ctx.db.patch(vehicle!._id, { marketValue: 915_000 });
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'CAR-worn')).unique();
      await ctx.db.patch(condition!._id, { overallPercent: 55 });
    });
    expect((await affordable.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);

    const formerSystemCar = await setup({ username: 'flip', price: 950_000, ageMinutes: 300 });
    await formerSystemCar.t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 135, affordableMarketValueLimit: 1_000_000,
        affordableExtraPercent: 15 });
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'CAR-flip')).unique();
      await ctx.db.patch(vehicle!._id, { marketValue: 915_000, ownershipHistory: [
        { id: 'system', ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
          acquiredAt: NOW - 2_000_000, acquiredPrice: 600_000, releasedAt: NOW - 1_000_000 },
        { id: 'player', ownerType: 'player', ownerId: String(vehicle!.ownerId), ownerName: 'flip',
          acquiredAt: NOW - 1_000_000, acquiredPrice: 750_000 },
      ] });
    });
    expect((await formerSystemCar.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await formerSystemCar.state()).decision?.status).toBe('bought');
  });

  test('piyasa fiyatındaki düşük kondisyonlu araç önce şans aşamalarına girer, son aşamada alınır', async () => {
    const { t, state } = await setup({ price: 1_000_000, ageMinutes: 30, probabilities: [0, 0, 0, 0] });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { maximumAskPercent: 100, offerMaximumAskPercent: 105,
        offerEnabled: true, offerProbabilityPercent: 100 });
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'CAR-seller')).unique();
      await ctx.db.patch(condition!._id, { overallPercent: 53, airbagStatus: 'deployed' });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await state()).decision).toMatchObject({ status: 'watching', attemptedStages: [0] });
    vi.advanceTimersByTime(270 * 60_000);
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await state()).decision?.status).toBe('bought');
    expect((await state()).transactions).toHaveLength(1);
  });

  test('teklif sınırındaki ilan, teklif şansı tutmadığında manuel inceleme sayılmaz', async () => {
    const { t, state } = await setup({ price: 1_000_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 0, minimumAgeMinutes: 30 });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await state()).decision?.status).toBe('watching');
  });

  test('teklif açıkken güvenli tutarda tek teklif oluşturur ve bütçeyi ayırır', async () => {
    const { t, state } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 100 });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    const first = await state();
    expect(first.decision).toMatchObject({ status: 'offered', price: 720_000, initialOfferPrice: 720_000,
      askingPrice: 900_000,
      expiresAt: NOW + 24 * 3600_000 });
    const settings = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(settings).toMatchObject({ reservedCount: 1, reservedBudget: 720_000 });
    await t.mutation(internal.systemBuyer.tick, {});
    const after = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(after).toMatchObject({ reservedCount: 1, reservedBudget: 720_000 });
    expect((await state()).transactions).toHaveLength(0);
    vi.advanceTimersByTime(24 * 3600_000 + 1);
    expect(await t.mutation(internal.systemBuyer.expireOffers, {})).toBe(1);
    const expired = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(expired).toMatchObject({ reservedCount: 0, reservedBudget: 0 });
  });

  test('sistem, oyuncuların %80 alt teklif sınırının altına teklif göndermez', async () => {
    const { t, state } = await setup({ price: 1_000_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 100 });
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'CAR-seller')).unique();
      await ctx.db.patch(condition!._id, { overallPercent: 70 });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await state()).decision).toMatchObject({ status: 'manual_review' });
    const settings = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(settings).toMatchObject({ reservedCount: 0, reservedBudget: 0 });
  });

  test('satıcı sistem teklifini kabul edince satış tek kez gerçekleşir', async () => {
    const { t, state, userId } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 100 });
    });
    await t.mutation(internal.systemBuyer.tick, {});
    const seller = t.withIdentity({ subject: userId });
    expect(await seller.query(api.systemBuyer.offerForMyListing, { listingGameId: 'LIST-seller' }))
      .toMatchObject({ amount: 720_000 });
    expect(await seller.mutation(api.systemBuyer.respondToOffer, { listingGameId: 'LIST-seller', action: 'accept' }))
      .toEqual({ price: 720_000 });
    const result = await state();
    expect(result.listing?.status).toBe('closed');
    expect(result.decision?.status).toBe('bought');
    expect(result.transactions).toHaveLength(1);
    expect(result.seller?.balance).toBe(820_000);
    const settings = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(settings).toMatchObject({ boughtToday: 1, spentToday: 720_000, reservedCount: 0, reservedBudget: 0 });
  });

  test('Sistem Alıcısı teklifi satıcının Teklifler listesinde görünür ve uygun karşı teklif alınır', async () => {
    const { t, state, userId } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 100 });
    });
    await t.mutation(internal.systemBuyer.tick, {});
    const seller = t.withIdentity({ subject: userId });
    expect(await seller.query(api.systemBuyer.offersForMe, {})).toMatchObject([
      { listingGameId: 'LIST-seller', amount: 720_000, askingPrice: 900_000, status: 'offered' },
    ]);
    expect(await seller.mutation(api.systemBuyer.respondToOffer, {
      listingGameId: 'LIST-seller', action: 'counter', counterPrice: 800_000,
    })).toEqual({ price: 800_000 });
    expect((await state()).decision).toMatchObject({ status: 'bought', initialOfferPrice: 720_000,
      counterPrice: 800_000, price: 800_000 });
    expect((await seller.query(api.systemBuyer.offersForMe, {}))[0]).toMatchObject({
      amount: 720_000, counterPrice: 800_000, status: 'bought',
    });
  });

  test('güvenli sınırı aşan karşı teklif reddedilir ve bütçe rezervi bırakılır', async () => {
    const { t, state, userId } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { offerEnabled: true, offerProbabilityPercent: 100 });
    });
    await t.mutation(internal.systemBuyer.tick, {});
    const seller = t.withIdentity({ subject: userId });
    expect(await seller.mutation(api.systemBuyer.respondToOffer, {
      listingGameId: 'LIST-seller', action: 'counter', counterPrice: 880_000,
    })).toBeNull();
    expect((await state()).decision).toMatchObject({ status: 'declined', counterPrice: 880_000 });
    expect((await state()).transactions).toHaveLength(0);
    const settings = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(settings).toMatchObject({ reservedCount: 0, reservedBudget: 0 });
  });

  test('admin_tk ve dolu bütçe alınmaz; eski ilan yeni taramada bekletilir', async () => {
    const admin = await setup({ username: 'admin_tk' });
    expect((await admin.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    const backlog = await setup({ enabledAt: NOW - 60 * 60_000, legacyScanStartedAt: NOW });
    expect((await backlog.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    vi.advanceTimersByTime(30 * 60_000);
    expect((await backlog.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    vi.setSystemTime(NOW);
    const budget = await setup();
    await budget.t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { dailyBudget: 100_000 });
    });
    expect((await budget.t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await budget.state()).decision?.reason).toContain('bütçe');
  });

  test('limitsiz bütçede açık teklifler doğrudan alım hakkını tüketmez', async () => {
    const { t, state } = await setup({ ageMinutes: 300 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, {
        dailyBudget: 0, reservedCount: 2, reservedBudget: 4_000_000,
      });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
    expect((await state()).transactions).toHaveLength(1);
    const settings = await t.run(ctx => ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique());
    expect(settings).toMatchObject({ boughtToday: 1, spentToday: 800_000, reservedCount: 2, reservedBudget: 4_000_000 });
  });

  test('limitsiz bütçe güvenli sistem teklifini de engellemez', async () => {
    const { t, state } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      await ctx.db.patch(settings!._id, { dailyBudget: 0, offerEnabled: true, offerProbabilityPercent: 100 });
    });
    await t.mutation(internal.systemBuyer.tick, {});
    expect((await state()).decision).toMatchObject({ status: 'offered' });
  });

  test('mevcut canlı ayar ilk taramada eski ilanlar için güvenli başlangıç oluşturur', async () => {
    const { t, state } = await setup({ enabledAt: NOW - 60 * 60_000, legacyScanStartedAt: null });
    expect(await t.mutation(internal.systemBuyer.tick, {})).toEqual({ scanned: 0, bought: 0 });
    expect((await state()).transactions).toHaveLength(0);
    await t.run(async ctx => {
      const settings = await ctx.db.query('systemBuyerSettings').withIndex('by_key', q => q.eq('key', 'default')).unique();
      expect(settings?.legacyScanStartedAt).toBe(NOW);
    });
    vi.advanceTimersByTime(30 * 60_000);
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(1);
  });

  test('çok sayfalı tarama sonraki zamanlayıcı çalışmasında devam eder', async () => {
    const { t } = await setup({ price: 900_000 });
    await t.run(async ctx => {
      const original = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', 'LIST-seller')).unique();
      for (let index = 0; index < 25; index += 1) {
        const { _id, _creationTime, ...listing } = original!;
        await ctx.db.insert('listings', { ...listing, gameId: `LIST-extra-${index}`,
          publishedAt: NOW - (301 + index) * 60_000 });
      }
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).scanned).toBe(20);
    vi.advanceTimersByTime(15 * 60_000);
    expect((await t.mutation(internal.systemBuyer.tick, {})).scanned).toBe(6);
    const decisions = await t.run(ctx => ctx.db.query('systemBuyerDecisions').collect());
    expect(decisions).toHaveLength(26);
  });

  test('bekleyen gerçek oyuncu teklifi varken bot geri çekilir', async () => {
    const { t, state } = await setup();
    await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const buyerId = await ctx.db.insert('players', {
        ...playerDefaults, userId, username: 'buyer', displayName: 'buyer', createdAt: NOW,
      });
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', 'LIST-seller')).unique();
      await ctx.db.insert('offers', {
        listingGameId: 'LIST-seller', vehicleGameId: 'CAR-seller', buyerId, buyerName: 'buyer',
        sellerType: 'player', sellerId: listing!.sellerId, sellerName: 'seller', askingPrice: 800_000,
        amount: 790_000, status: 'pending', events: [], createdAt: NOW, updatedAt: NOW,
      });
    });
    expect((await t.mutation(internal.systemBuyer.tick, {})).bought).toBe(0);
    expect((await state()).transactions).toHaveLength(0);
  });

  test('eşzamanlı zamanlayıcı denemeleri aynı ilanı iki kez alamaz', async () => {
    const { t, state } = await setup();
    const results = await Promise.all([
      t.mutation(internal.systemBuyer.tick, {}), t.mutation(internal.systemBuyer.tick, {}),
    ]);
    expect(results.reduce((count, result) => count + result.bought, 0)).toBe(1);
    expect((await state()).transactions).toHaveLength(1);
  });
});
