import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

const playerData = (userId: any, username: string) => ({
  userId,
  role: 'player' as const,
  displayName: username,
  username,
  city: 'İstanbul',
  balance: 2_000_000,
  xp: 0,
  level: 1,
  levelTitle: 'Acemi Satıcı',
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
  profileFrame: 'default',
  unlockedProfileFrames: ['default'],
  showcaseVehicleIds: [],
  avatarInitials: username.slice(0, 2).toUpperCase(),
  createdAt: Date.now(),
});

async function collectPages<T>(load: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const result = await load(cursor);
    items.push(...result.page);
    cursor = result.isDone ? null : result.continueCursor;
  } while (cursor !== null);
  return items;
}

describe('Teklif geçmişi sayfalama', () => {
  test('ilan ekranı 100 yeni yabancı teklif gelse de alıcının kendi açık teklifini gösterir', async () => {
    const t = convexTest(schema, modules);
    const { buyerUserId, ownId } = await t.run(async (ctx) => {
      const buyerUserId = await ctx.db.insert('users', {});
      const sellerUserId = await ctx.db.insert('users', {});
      const otherUserId = await ctx.db.insert('users', {});
      const buyerId = await ctx.db.insert('players', playerData(buyerUserId, 'Alıcı'));
      const sellerId = await ctx.db.insert('players', playerData(sellerUserId, 'Satıcı'));
      const otherId = await ctx.db.insert('players', playerData(otherUserId, 'Diğer'));
      const base = {
        listingGameId: 'CROWDED-LISTING', vehicleGameId: 'CROWDED-VEHICLE', sellerType: 'player' as const,
        sellerId, sellerName: 'Satıcı', askingPrice: 900_000, amount: 800_000,
        status: 'pending' as const, events: [], expiresAt: Date.now() + 86_400_000,
      };
      const ownId = await ctx.db.insert('offers', { ...base, buyerId, buyerName: 'Alıcı', createdAt: 1, updatedAt: 1 });
      for (let index = 0; index < 110; index += 1) {
        await ctx.db.insert('offers', { ...base, buyerId: otherId, buyerName: 'Diğer', createdAt: index + 2, updatedAt: index + 2 });
      }
      return { buyerUserId, ownId };
    });
    const offers = await t.withIdentity({ subject: buyerUserId }).query(api.offers.forListing, { listingGameId: 'CROWDED-LISTING' });
    expect(offers.map((offer) => offer._id)).toContain(ownId);
    expect(offers).toHaveLength(1);
  });

  test('100 kaydı aşan fiyat ve takas geçmişini iki rolden eksiksiz getirir', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId, otherId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const otherUserId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerData(userId, 'Geçmiş Sahibi'));
      const otherId = await ctx.db.insert('players', playerData(otherUserId, 'Diğer Oyuncu'));
      for (let index = 0; index < 135; index += 1) {
        const currentIsSender = index % 2 === 0;
        await ctx.db.insert('offers', {
          listingGameId: `OFFER-LISTING-${index}`,
          vehicleGameId: `OFFER-VEHICLE-${index}`,
          buyerId: currentIsSender ? playerId : otherId,
          buyerName: currentIsSender ? 'Geçmiş Sahibi' : 'Diğer Oyuncu',
          sellerType: 'player',
          sellerId: currentIsSender ? otherId : playerId,
          sellerName: currentIsSender ? 'Diğer Oyuncu' : 'Geçmiş Sahibi',
          askingPrice: 900_000,
          amount: 800_000,
          status: 'rejected',
          events: [],
          createdAt: index + 1,
          updatedAt: index + 1,
        });
        await ctx.db.insert('tradeOffers', {
          listingGameId: `TRADE-LISTING-${index}`,
          targetVehicleGameId: `TRADE-TARGET-${index}`,
          offeredVehicleGameId: `TRADE-OFFERED-${index}`,
          proposerId: currentIsSender ? playerId : otherId,
          proposerName: currentIsSender ? 'Geçmiş Sahibi' : 'Diğer Oyuncu',
          recipientId: currentIsSender ? otherId : playerId,
          recipientName: currentIsSender ? 'Diğer Oyuncu' : 'Geçmiş Sahibi',
          targetVehicleTitle: 'Hedef Araç',
          offeredVehicleTitle: 'Teklif Aracı',
          targetVehicleValue: 900_000,
          offeredVehicleValue: 800_000,
          offeredVehicleScrapHistory: false,
          cashAmount: 100_000,
          feeEstimate: 9_000,
          status: 'rejected',
          events: [],
          expiresAt: 1_000_000,
          createdAt: index + 1,
          updatedAt: index + 1,
        });
      }
      return { userId, playerId, otherId };
    });
    const client = t.withIdentity({ subject: userId });

    const [bought, sold, proposed, received, rejectedBought, rejectedSold] = await Promise.all([
      collectPages((cursor) => client.query(api.offers.mineAsBuyerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.offers.mineAsSellerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.tradeOffers.mineAsProposerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.tradeOffers.mineAsRecipientPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.offers.mineByStatusPaged, { role: 'buyer', status: 'rejected', paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.offers.mineByStatusPaged, { role: 'seller', status: 'rejected', paginationOpts: { numItems: 17, cursor } })),
    ]);
    const offers = [...bought, ...sold].sort((a, b) => b.updatedAt - a.updatedAt);
    const trades = [...proposed, ...received].sort((a, b) => b.updatedAt - a.updatedAt);
    expect(offers).toHaveLength(135);
    expect([...rejectedBought, ...rejectedSold]).toHaveLength(135);
    expect(new Set([...rejectedBought, ...rejectedSold].map((offer) => offer._id)).size).toBe(135);
    expect(trades).toHaveLength(135);
    expect(new Set(offers.map((offer) => offer._id)).size).toBe(135);
    expect(new Set(trades.map((offer) => offer._id)).size).toBe(135);
    expect(offers[0]?.updatedAt).toBe(135);
    expect(trades[0]?.updatedAt).toBe(135);
    expect(offers.every((offer) => offer.buyerId === playerId || offer.sellerId === playerId)).toBe(true);

    const firstPage = await client.query(api.offers.mineByStatusPaged, {
      role: 'buyer', status: 'rejected', paginationOpts: { numItems: 10, cursor: null },
    });
    await t.run(async (ctx) => {
      await ctx.db.insert('offers', {
        listingGameId: 'NEW-ARRIVAL', vehicleGameId: 'NEW-VEHICLE',
        buyerId: playerId, buyerName: 'Geçmiş Sahibi', sellerType: 'player',
        sellerId: otherId, sellerName: 'Diğer Oyuncu', askingPrice: 900_000,
        amount: 800_000, status: 'rejected', events: [], createdAt: 1_000,
        updatedAt: 1_000,
      });
    });
    const nextPage = await client.query(api.offers.mineByStatusPaged, {
      role: 'buyer', status: 'rejected', paginationOpts: { numItems: 10, cursor: firstPage.continueCursor },
    });
    const refreshed = await client.query(api.offers.mineByStatusPaged, {
      role: 'buyer', status: 'rejected', paginationOpts: { numItems: 10, cursor: null },
    });
    expect(refreshed.page[0]?.listingGameId).toBe('NEW-ARRIVAL');
    expect(nextPage.page.some((offer) => firstPage.page.some((old) => old._id === offer._id))).toBe(false);
  });
});
