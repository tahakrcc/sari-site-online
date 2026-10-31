/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import type { QueryCtx } from './_generated/server';
import schema from './schema';
import { board } from './brandMarket';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { BRAND_MARKET, vehicleMarketFactor } from '../shared/brandMarket';
import { brandStartingPrice } from './lib/brandMarketPrice';
import { CATALOG_SEED } from './lib/catalogSeed';
import { brandMarketEventForHour } from '../shared/brandMarketNews';

const AURIN_START = brandStartingPrice('Aurin');

afterEach(() => vi.useRealTimers());
async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T10:00:00Z'));
  const t = convexTest(schema, modules);
  const users = await t.run(async ctx => {
    const result = [];
    for (const username of ['first', 'second']) {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, username, displayName: username, role: 'player', avatarInitials: 'T', avatarStyle: 'driver',
        city: 'İstanbul', balance: 2_000_000, xp: 0, level: 3, levelTitle: 'Yeni', reputationRating: 5,
        reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
        totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      result.push({ userId, playerId });
    }
    await ctx.db.insert('vehicleCatalog', { brand: 'Aurin', model: 'A4', model3d: 'aurin-a4', category: 'automobile',
      bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, createdAt: Date.now() });
    return result;
  });
  await t.mutation(internal.brandMarket.syncBrands, {});
  return { t, users, first: t.withIdentity({ subject: users[0].userId }), second: t.withIdentity({ subject: users[1].userId }) };
}
async function currentPrice(player: ReturnType<Awaited<ReturnType<typeof setup>>['t']['withIdentity']>) {
  const market = (await player.query(api.brandMarket.board, {})).markets.find((row: { brand: string }) => row.brand === 'Aurin');
  if (!market) throw new Error('Aurin piyasası bulunamadı.');
  return market.price as number;
}

async function aurinMarket(player: ReturnType<Awaited<ReturnType<typeof setup>>['t']['withIdentity']>) {
  const market = (await player.query(api.brandMarket.board, {})).markets.find((row: { brand: string }) => row.brand === 'Aurin');
  if (!market) throw new Error('Aurin piyasası bulunamadı.');
  return market;
}

describe('marka piyasası', () => {
  it('keeps every brand-market endpoint locked before level 3', async () => {
    const { t, users, first } = await setup();
    await t.run(ctx => ctx.db.patch(users[0].playerId, { level: 2 }));
    await expect(first.query(api.brandMarket.board, {})).rejects.toThrow('Seviye 3');
    await expect(first.query(api.brandMarket.detail, { brand: 'Aurin' })).rejects.toThrow('Seviye 3');
    await expect(first.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: true, alertsEnabled: false })).rejects.toThrow('Seviye 3');
    await expect(first.mutation(api.brandMarket.ensureReady, {})).rejects.toThrow('Seviye 3');
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 1, expectedPrice: AURIN_START })).rejects.toThrow('Seviye 3');
  });

  it('acknowledges only earned feature, frame and badge unlocks on the player account', async () => {
    const { t, users, first } = await setup();
    expect(await first.mutation(api.players.acknowledgeFeatureUnlocks, { unlockIds: ['brand-market', 'gallery', 'unknown'] })).toEqual(['brand-market']);
    expect((await t.run(ctx => ctx.db.get(users[0].playerId)))?.acknowledgedFeatureUnlocks).toEqual(['brand-market']);
    await t.run(ctx => ctx.db.patch(users[0].playerId, {
      level: 30,
      achievements: [{ id: 'level-25', title: 'Uzman Tüccar', description: 'Seviye 25’e ulaştın.' }],
    }));
    expect(await first.mutation(api.players.acknowledgeFeatureUnlocks, {
      unlockIds: ['gallery', 'frame:platinum', 'badge:level-25', 'frame:elite', 'badge:level-100'],
    })).toEqual(['brand-market', 'gallery', 'frame:platinum', 'badge:level-25']);
  });

  it('keeps favorites and bells private to each player and sends alerts only to opted-in players', async () => {
    const { t, users, first, second } = await setup();
    await expect(t.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: true, alertsEnabled: true, targetPrice: AURIN_START + 100 })).rejects.toThrow();
    await first.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: true, alertsEnabled: true, targetPrice: AURIN_START + 100 });
    expect(await aurinMarket(first)).toMatchObject({ favorite: true, alertsEnabled: true });
    expect(await aurinMarket(second)).toMatchObject({ favorite: false, alertsEnabled: false });
    await t.mutation(internal.brandMarket.notifyWatchers, { brand: 'Aurin', title: 'Piyasa haberi', message: 'Oyun içi gelişme.' });
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).collect())).toHaveLength(1);
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', users[1].playerId)).collect())).toHaveLength(0);
    await first.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: true, alertsEnabled: false });
    await t.mutation(internal.brandMarket.notifyWatchers, { brand: 'Aurin', title: 'İkinci haber', message: 'Yeni gelişme.' });
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).collect())).toHaveLength(1);
  });

  it('requires a target price, stores its direction and sends a one-shot alert when crossed', async () => {
    const { t, users, first } = await setup();
    await expect(first.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: false, alertsEnabled: true })).rejects.toThrow('hedef fiyat');
    const targetPrice = AURIN_START + 5;
    await first.mutation(api.brandMarket.setWatch, { brand: 'Aurin', favorite: false, alertsEnabled: true, targetPrice });
    expect(await aurinMarket(first)).toMatchObject({ alertsEnabled: true, alertTargetPrice: targetPrice });
    await t.mutation(internal.brandMarket.notifyPriceTargets, {
      brand: 'Aurin', oldPrice: AURIN_START, newPrice: targetPrice + 1,
    });
    expect(await aurinMarket(first)).toMatchObject({ alertsEnabled: false, alertTargetPrice: targetPrice });
    const notifications = await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).collect());
    expect(notifications).toHaveLength(1);
    expect(notifications[0].type).toBe('brand_market_target');
    await t.mutation(internal.brandMarket.notifyPriceTargets, {
      brand: 'Aurin', oldPrice: AURIN_START, newPrice: targetPrice + 2,
    });
    expect(await t.run(ctx => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).collect())).toHaveLength(1);
  });

  it('requires authentication and prevents players from selling another account’s position', async () => {
    const { t, first, second } = await setup();
    await expect(t.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 1, expectedPrice: AURIN_START })).rejects.toThrow();
    await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 20, expectedPrice: AURIN_START });
    await expect(second.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'sell', quantity: 1, expectedPrice: await currentPrice(second) })).rejects.toThrow('yeterli pay');
    expect((await aurinMarket(second)).quantity).toBe(0);
  });

  it('charges both spread and fee, returns sale proceeds once, and does not mint cash on a round trip', async () => {
    const { t, users, first } = await setup();
    const buy = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 100, expectedPrice: AURIN_START });
    expect(buy.net).toBeGreaterThan(100 * AURIN_START);
    const afterBuy = await t.run(ctx => ctx.db.get(users[0].playerId));
    expect(afterBuy?.balance).toBe(2_000_000 - buy.net);
    const sell = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'sell', quantity: 100, expectedPrice: await currentPrice(first) });
    expect(sell.net).toBeLessThan(buy.net);
    const afterSell = await t.run(ctx => ctx.db.get(users[0].playerId));
    expect(afterSell?.balance).toBe(2_000_000 - buy.net + sell.net);
    expect(afterSell!.balance).toBeLessThan(2_000_000);
    expect(await t.run(ctx => ctx.db.query('brandPositions').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).first())).toBeNull();
  });

  it('rejects invalid or oversized orders and caps vehicle value effects', async () => {
    const { first } = await setup();
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: -1, expectedPrice: AURIN_START })).rejects.toThrow('Adet');
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 1.5, expectedPrice: AURIN_START })).rejects.toThrow('Adet');
    expect(vehicleMarketFactor(10_000)).toBeCloseTo(1 + BRAND_MARKET.maximumVehicleEffect);
    expect(vehicleMarketFactor(0)).toBeCloseTo(1 - BRAND_MARKET.maximumVehicleEffect);
  });

  it('allows large positions and orders while preserving balance and partial-sale cost basis', async () => {
    const { t, users, first } = await setup();
    await t.run(ctx => ctx.db.patch(users[0].playerId, { balance: 100_000_000 }));
    const buy = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 4000, expectedPrice: AURIN_START });
    expect(buy.net).toBeGreaterThan(5_000_000);
    const extra = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 2000, expectedPrice: AURIN_START });
    const sale = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'sell', quantity: 3000, expectedPrice: AURIN_START });
    const position = await t.run(ctx => ctx.db.query('brandPositions').withIndex('by_player', q => q.eq('playerId', users[0].playerId)).first());
    expect(position).toMatchObject({ quantity: 3000, costBasis: Math.round((buy.net + extra.net) / 2) });
    expect((await t.run(ctx => ctx.db.get(users[0].playerId)))?.balance).toBe(100_000_000 - buy.net - extra.net + sale.net);
  });

  it('rejects unaffordable and numerically unsafe large orders without creating positions', async () => {
    const { t, users, first } = await setup();
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 4000, expectedPrice: AURIN_START })).rejects.toThrow('bakiye');
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: Number.MAX_SAFE_INTEGER, expectedPrice: AURIN_START })).rejects.toThrow('güvenli');
    expect((await t.run(ctx => ctx.db.get(users[0].playerId)))?.balance).toBe(2_000_000);
    expect(await t.run(ctx => ctx.db.query('brandPositions').collect())).toHaveLength(0);
  });

  it('allows admin_tk large trades without changing the unlimited account balance', async () => {
    const { t, users, first } = await setup();
    await t.run(ctx => ctx.db.patch(users[0].playerId, { role: 'admin', username: 'admin_tk', balance: 0 }));
    await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 10000, expectedPrice: AURIN_START });
    await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'sell', quantity: 10000, expectedPrice: AURIN_START });
    expect((await t.run(ctx => ctx.db.get(users[0].playerId)))?.balance).toBe(0);
    expect(await t.run(ctx => ctx.db.query('brandPositions').collect())).toHaveLength(0);
  });

  it('checks remaining balance again on a second large buy', async () => {
    const { t, users, first } = await setup();
    await t.run(ctx => ctx.db.patch(users[0].playerId, { balance: 20_000_000 }));
    const buy = await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 4000, expectedPrice: AURIN_START });
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 4000, expectedPrice: AURIN_START })).rejects.toThrow('bakiye');
    expect((await t.run(ctx => ctx.db.get(users[0].playerId)))?.balance).toBe(20_000_000 - buy.net);
  });

  it('does not let share orders move the vehicle-market index', async () => {
    const { t, first } = await setup();
    for (let index = 0; index < 10; index++) await first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 50, expectedPrice: AURIN_START });
    const market = await aurinMarket(first);
    expect(market.price).toBe(AURIN_START);
    expect((await t.run(ctx => ctx.db.query('brandTrades').withIndex('by_brand_createdAt', q => q.eq('brand', 'Aurin')).take(20)))).toHaveLength(10);
  });

  it('keeps the market moving by itself when there are no recent vehicle sales', async () => {
    const { t, first } = await setup();
    const before = await currentPrice(first);
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await t.mutation(internal.brandMarket.tick, {});
    expect(await currentPrice(first)).not.toBe(before);
  });

  it('moves at five-minute intervals without accepting duplicate early ticks', async () => {
    const { t, first } = await setup();
    const before = await currentPrice(first);
    vi.setSystemTime(Date.now() + 4 * 60_000);
    await t.mutation(internal.brandMarket.tick, {});
    expect(await currentPrice(first)).toBe(before);
    vi.setSystemTime(Date.now() + 60_000);
    await t.mutation(internal.brandMarket.tick, {});
    expect(await currentPrice(first)).not.toBe(before);
  });

  it('moves from vehicle-market activity and then requires a fresh trade confirmation', async () => {
    const { t, first } = await setup();
    const bucketAt = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    await t.run(async ctx => {
      const activity = {
        bucketAt, weightedSales: 8, grossSales: 9_000_000,
        priceRatioWeight: 8, weightedPriceRatioTotal: 8.8,
        listingDurationWeight: 8, weightedListingDurationHours: 96,
      };
      await ctx.db.insert('brandMarketActivityBuckets', { brand: 'Aurin', ...activity });
      await ctx.db.insert('brandMarketActivityBuckets', { brand: '__all_brands__', ...activity });
      await ctx.db.insert('marketAggregations', { brand: 'Aurin', model: 'A4', count: 5, category: 'automobile' });
    });
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await t.mutation(internal.brandMarket.tick, {});
    expect(await currentPrice(first)).toBeGreaterThan(AURIN_START);
    await expect(first.mutation(api.brandMarket.trade, { brand: 'Aurin', side: 'buy', quantity: 1, expectedPrice: AURIN_START })).rejects.toThrow('Fiyat değişti');
  });

  it('applies a brand news event to the index in the same hourly tick', async () => {
    const { t, first } = await setup();
    const start = Date.now() + 60 * 60_000;
    let eventAt = start;
    let event = brandMarketEventForHour('Aurin', eventAt);
    while (!event && eventAt < start + 2_000 * 60 * 60_000) {
      eventAt += 60 * 60_000;
      event = brandMarketEventForHour('Aurin', eventAt);
    }
    expect(event).not.toBeNull();
    vi.setSystemTime(eventAt);
    await t.mutation(internal.brandMarket.tick, {});
    const price = await currentPrice(first);
    expect(event?.direction === 'up' ? price > AURIN_START : price < AURIN_START).toBe(true);
    const detail = await first.query(api.brandMarket.detail, { brand: 'Aurin' });
    if (!detail) throw new Error('Aurin piyasa detayı bulunamadı.');
    expect(detail.news[0]).toMatchObject({ title: event?.title, direction: event?.direction });
  });

  it('creates every canonical brand market when the live catalog is only partially imported', async () => {
    const { first } = await setup();
    const board = await first.query(api.brandMarket.board, {});
    expect(board.markets).toHaveLength(new Set(CATALOG_SEED.map(model => model.brand)).size);
    expect(board.markets.map((row: { brand: string }) => row.brand)).toEqual(expect.arrayContaining(['Aurin', 'Harvin', 'Chevrol']));
    expect(new Set(board.markets.map((row: { price: number }) => row.price)).size).toBeGreaterThan(20);
    expect(board.markets.every((row: { history: number[] }) => row.history.length === 24)).toBe(true);
    expect(board.markets.some((row: { changePercent: number }) => Math.abs(row.changePercent) >= 0.005)).toBe(true);
  });
});

it('omits unused news reads while preserving board data and the legacy response', async () => {
  const { t, first } = await setup();
  await t.run(ctx => ctx.db.insert('brandMarketNews', {
    brand: 'Aurin', title: 'News', summary: 'Summary', direction: 'up', impactBps: 100, createdAt: Date.now(),
    formulaVersion: BRAND_MARKET.formulaVersion,
  }));
  const original = await first.query(api.brandMarket.board, {});
  expect(original.news).toHaveLength(1);
  await first.run(async ctx => {
    const query = vi.fn(ctx.db.query.bind(ctx.db));
    const light = await (board as unknown as { _handler: (ctx: QueryCtx, args: FunctionArgs<typeof api.brandMarket.board>) => Promise<FunctionReturnType<typeof api.brandMarket.board>> })._handler({ ...ctx, db: { ...ctx.db, query: query as typeof ctx.db.query } }, { includeNews: false });
    expect(light).toEqual({ ...original, news: [] });
    expect(query.mock.calls.some(([table]) => table === 'brandMarketNews')).toBe(false);
  });
});

it('does not queue maintenance per player, and cron can recover missing markets', async () => {
  const { t, first, second } = await setup();
  await t.run(async ctx => { for (const row of await ctx.db.query('brandMarkets').collect()) await ctx.db.delete(row._id); });
  const before = await t.run(ctx => ctx.db.system.query('_scheduled_functions').collect());
  await Promise.all(Array.from({ length: 20 }, (_, index) => (index % 2 ? first : second).mutation(api.brandMarket.ensureReady, {})));
  const after = await t.run(ctx => ctx.db.system.query('_scheduled_functions').collect());
  expect(after.length).toBe(before.length);
  await t.mutation(internal.brandMarket.syncBrands, {});
  expect((await first.query(api.brandMarket.board, {})).markets).toHaveLength(new Set(CATALOG_SEED.map(model => model.brand)).size);
});
