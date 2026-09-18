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
  test('100 kaydı aşan fiyat ve takas geçmişini iki rolden eksiksiz getirir', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId } = await t.run(async (ctx) => {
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
      return { userId, playerId };
    });
    const client = t.withIdentity({ subject: userId });

    const [bought, sold, proposed, received] = await Promise.all([
      collectPages((cursor) => client.query(api.offers.mineAsBuyerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.offers.mineAsSellerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.tradeOffers.mineAsProposerPaged, { paginationOpts: { numItems: 17, cursor } })),
      collectPages((cursor) => client.query(api.tradeOffers.mineAsRecipientPaged, { paginationOpts: { numItems: 17, cursor } })),
    ]);
    const offers = [...bought, ...sold].sort((a, b) => b.updatedAt - a.updatedAt);
    const trades = [...proposed, ...received].sort((a, b) => b.updatedAt - a.updatedAt);
    expect(offers).toHaveLength(135);
    expect(trades).toHaveLength(135);
    expect(new Set(offers.map((offer) => offer._id)).size).toBe(135);
    expect(new Set(trades.map((offer) => offer._id)).size).toBe(135);
    expect(offers[0]?.updatedAt).toBe(135);
    expect(trades[0]?.updatedAt).toBe(135);
    expect(offers.every((offer) => offer.buyerId === playerId || offer.sellerId === playerId)).toBe(true);
  });
});
