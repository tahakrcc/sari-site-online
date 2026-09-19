/// <reference types="vite/client" />
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');
const backfillListingSellerStats = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; counted: number; isDone: boolean }
>('migrations/backfillListingSellerStats:run');

describe('İlanlarım sayfalaması ve aktif ilan sayacı', () => {
  it('100 üzerindeki ilanları eksiksiz sayfalar ve sayaç kapanışta atomik azalır', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId,
        role: 'player',
        displayName: 'Çok İlanlı Oyuncu',
        username: 'cok_ilanli',
        avatarInitials: 'Çİ',
        city: 'İstanbul',
        balance: 10_000_000,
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
      });
      for (let index = 0; index < 125; index += 1) {
        await ctx.db.insert('listings', {
          gameId: `owned-${index}`,
          vehicleGameId: `vehicle-${index}`,
          brand: 'Test',
          model: 'Model',
          trim: 'Standart',
          year: 2026,
          mileage: index,
          price: 1_000_000 + index,
          location: 'İstanbul',
          sellerType: 'player',
          sellerId: playerId,
          sellerName: 'Çok İlanlı Oyuncu',
          sellerRating: 5,
          status: 'active',
          fuel: 'Benzin',
          transmission: 'Otomatik',
          color: 'Sarı',
          postedAtLabel: 'Şimdi',
          publishedAt: index,
        });
      }
      await ctx.db.insert('listings', {
        gameId: 'owned-closed',
        vehicleGameId: 'vehicle-closed',
        brand: 'Test', model: 'Model', trim: 'Standart', year: 2026, mileage: 0,
        price: 1_000_000, location: 'İstanbul', sellerType: 'player', sellerId: playerId,
        sellerName: 'Çok İlanlı Oyuncu', sellerRating: 5, status: 'closed', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'Sarı', postedAtLabel: 'Şimdi', publishedAt: 0,
      });
      return { userId, playerId };
    });
    const client = t.withIdentity({ subject: userId });

    expect(await client.query(api.listings.myActiveCounts, {})).toMatchObject({ total: 125, personal: 125 });

    let cursor: string | null = null;
    const ids: string[] = [];
    do {
      const page: { page: Array<{ id: string }>; isDone: boolean; continueCursor: string } = await client.query(api.listings.minePaged, {
        paginationOpts: { numItems: 30, cursor },
      });
      ids.push(...page.page.map((listing) => listing.id));
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor !== null);
    expect(ids).toHaveLength(125);
    expect(new Set(ids).size).toBe(125);
    expect(ids).not.toContain('owned-closed');
    expect(await client.query(api.listings.mine, {})).toHaveLength(100);

    await t.mutation(backfillListingSellerStats, {});
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await client.query(api.listings.myActiveCounts, {})).toMatchObject({ total: 125, personal: 125 });
    await t.mutation(backfillListingSellerStats, {});
    await t.finishAllScheduledFunctions(() => undefined);
    expect(await client.query(api.listings.myActiveCounts, {})).toMatchObject({ total: 125, personal: 125 });

    await client.mutation(api.listings.remove, { gameId: 'owned-0' });
    expect(await client.query(api.listings.myActiveCounts, {})).toMatchObject({ total: 124, personal: 124 });
    const statsRows = await t.run((ctx) => ctx.db
      .query('listingSellerStats')
      .withIndex('by_seller', (q) => q.eq('sellerId', playerId))
      .collect());
    expect(statsRows).toHaveLength(1);
  });
});
