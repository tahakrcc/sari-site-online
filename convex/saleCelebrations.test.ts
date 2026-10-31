/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { insertTransactionWithMetrics } from './lib/metrics';
const playerDefaults = {
  role: 'player' as const,
  avatarInitials: 'TK',
  city: 'Adana',
  balance: 20_000_000,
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
  profileFrame: 'standard',
  unlockedProfileFrames: ['standard'],
  showcaseVehicleIds: [],
};


async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    const otherUserId = await ctx.db.insert('users', {});
    const sellerId = await ctx.db.insert('players', { ...playerDefaults, userId, displayName: 'Seller', username: 'seller', createdAt: Date.now() });
    const otherId = await ctx.db.insert('players', { ...playerDefaults, userId: otherUserId, displayName: 'Other', username: 'other', createdAt: Date.now() });
    return { userId, otherUserId, sellerId, otherId };
  });
  const sale = (source: 'listing' | 'trade' | 'scrap' | 'consignment' = 'listing') => ({
    listingGameId: 'listing', vehicleGameId: 'vehicle', buyerType: 'player' as const, buyerId: ids.otherId, buyerName: 'Buyer', sellerType: 'player' as const, sellerId: ids.sellerId, sellerName: 'Seller', price: 100000, source, commission: source === 'consignment' ? 10000 : undefined, vehicleTitle: 'Test Car', completedAt: Date.now(),
  });
  return { t, ids, sale, seller: t.withIdentity({ subject: ids.userId }), other: t.withIdentity({ subject: ids.otherUserId }) };
}
describe('persistent sale receipts', () => {
  test('seller accounting is private across all transaction read paths', async () => {
    const { t, sale, seller, other } = await setup();
    const accounting = { acquisition: 60000, saleFees: 1000, proceeds: 99000, margin: 39000 };
    const transactionId = await t.run(ctx => ctx.db.insert('transactions', { ...sale(), sellerAccounting: accounting }));
    expect((await seller.query(api.transactions.getMine, { transactionId }))?.sellerAccounting).toEqual(accounting);
    expect((await other.query(api.transactions.getMine, { transactionId }))?.sellerAccounting).toBeUndefined();
    expect((await other.query(api.transactions.mineForListing, { listingGameId: 'listing' }))?.sellerAccounting).toBeUndefined();
    const paginationOpts = { numItems: 10, cursor: null };
    expect((await other.query(api.transactions.mineAsBuyerPaged, { paginationOpts })).page[0].sellerAccounting).toBeUndefined();
    expect((await seller.query(api.transactions.mineAsSellerPaged, { paginationOpts })).page[0].sellerAccounting).toEqual(accounting);
  });

  test('offline sales remain pending until acknowledged, then stay viewed across sessions', async () => {
    const { t, sale, seller, ids } = await setup();
    await t.run((ctx) => insertTransactionWithMetrics(ctx, sale('consignment')));
    const first = await seller.query(api.saleCelebrations.pending, {});
    expect(first.items).toHaveLength(1);
    expect(first.items[0].proceeds).toBe(90000);
    const anotherSession = t.withIdentity({ subject: ids.userId });
    expect((await anotherSession.query(api.saleCelebrations.pending, {})).items).toHaveLength(1);
    await seller.mutation(api.saleCelebrations.markViewed, { ids: [first.items[0]._id] });
    await seller.mutation(api.saleCelebrations.markViewed, { ids: [first.items[0]._id] });
    expect((await anotherSession.query(api.saleCelebrations.pending, {})).items).toHaveLength(0);
  });
  test('satış sonucu, komisyon sonrası gerçek satıcı gelirini gösterir', async () => {
    const { t, sale, seller } = await setup();
    await t.run(ctx => insertTransactionWithMetrics(ctx, {
      ...sale(), sellerAccounting: { acquisition: 50_000, saleFees: 2_000, proceeds: 98_000, margin: 48_000 },
    }));
    expect((await seller.query(api.saleCelebrations.pending, {})).items[0].proceeds).toBe(98_000);
    expect((await seller.query(api.saleCelebrations.pendingTransactions, {})).items[0].proceeds).toBe(98_000);
  });
  test('only seller can read or acknowledge; mixed ownership batch is atomic', async () => {
    const { t, sale, seller, other, ids } = await setup();
    await t.run((ctx) => insertTransactionWithMetrics(ctx, sale()));
    const rows = await seller.query(api.saleCelebrations.pending, {});
    expect((await other.query(api.saleCelebrations.pending, {})).items).toEqual([]);
    expect((await t.query(api.saleCelebrations.pending, {})).items).toEqual([]);
    await expect(other.mutation(api.saleCelebrations.markViewed, { ids: [rows.items[0]._id] })).rejects.toThrow();
    const own = await t.run((ctx) => ctx.db.insert('saleCelebrations', { sellerId: ids.otherId, transactionId: rows.items[0].transactionId, vehicleTitle: 'Own', proceeds: 1, completedAt: Date.now(), pending: true }));
    await expect(other.mutation(api.saleCelebrations.markViewed, { ids: [own, rows.items[0]._id] })).rejects.toThrow();
    expect((await other.query(api.saleCelebrations.pending, {})).items).toHaveLength(1);
  });
  test('legacy transactions and trade/scrap transfers do not trigger sales', async () => {
    const { t, sale, seller } = await setup();
    await t.run(async (ctx) => {
      await ctx.db.insert('transactions', sale());
      await insertTransactionWithMetrics(ctx, sale('trade'));
      await insertTransactionWithMetrics(ctx, sale('scrap'));
    });
    expect((await seller.query(api.saleCelebrations.pending, {})).items).toEqual([]);
  });
  test('bounded batches do not acknowledge a new sale arriving while a summary is open', async () => {
    const { t, sale, seller } = await setup();
    await t.run(async (ctx) => { for (let i = 0; i < 23; i++) await insertTransactionWithMetrics(ctx, sale()); });
    const first = await seller.query(api.saleCelebrations.pending, {});
    expect(first.items).toHaveLength(20); expect(first.hasMore).toBe(true);
    await t.run((ctx) => insertTransactionWithMetrics(ctx, sale()));
    await seller.mutation(api.saleCelebrations.markViewed, { ids: first.items.map((row) => row._id) });
    expect((await seller.query(api.saleCelebrations.pending, {})).items).toHaveLength(4);
  });
});

describe('buyer and seller transaction summaries', () => {
  test('remote completed offers queue buyer and seller receipts independently', async () => {
    const { t, sale, seller, other } = await setup();
    const transactionId = await t.run(ctx => insertTransactionWithMetrics(ctx, { ...sale(), source: 'offer' }));
    const buyerRows = await other.query(api.saleCelebrations.pendingTransactions, {});
    expect(buyerRows.items).toMatchObject([{ kind: 'purchase', proceeds: -100000, transactionId }]);
    const sellerRows = await seller.query(api.saleCelebrations.pendingTransactions, {});
    expect(sellerRows.items).toMatchObject([{ kind: 'sale', proceeds: 100000, transactionId }]);
    await expect(seller.mutation(api.saleCelebrations.acknowledgeTransactions, { ids: [buyerRows.items[0]._id] })).rejects.toThrow();
    await other.mutation(api.saleCelebrations.acknowledgePurchase, { transactionId });
    expect((await other.query(api.saleCelebrations.pendingTransactions, {})).items).toEqual([]);
    expect((await seller.query(api.saleCelebrations.pendingTransactions, {})).items).toHaveLength(1);
  });
  test('mixed batches preserve new transactions and cannot acknowledge another player', async () => {
    const { t, sale, seller, other, ids } = await setup();
    await t.run(async ctx => {
      for (let i = 0; i < 12; i++) {
        await insertTransactionWithMetrics(ctx, sale());
        await insertTransactionWithMetrics(ctx, { ...sale(), buyerId: ids.sellerId, sellerId: ids.otherId });
      }
    });
    const first = await seller.query(api.saleCelebrations.pendingTransactions, {});
    expect(first.items).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(first.items.some(row => row.kind === 'purchase')).toBe(true);
    await expect(other.mutation(api.saleCelebrations.acknowledgeTransactions, { ids: first.items.map(row => row._id) })).rejects.toThrow();
    await t.run(ctx => insertTransactionWithMetrics(ctx, sale()));
    await seller.mutation(api.saleCelebrations.acknowledgeTransactions, { ids: first.items.map(row => row._id) });
    expect((await seller.query(api.saleCelebrations.pendingTransactions, {})).items).toHaveLength(5);
    expect((await t.query(api.saleCelebrations.pendingTransactions, {})).items).toEqual([]);
  });
});
