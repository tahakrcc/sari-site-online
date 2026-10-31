import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

async function createPlayer(
  t: ReturnType<typeof convexTest>,
  name: string,
) {
  const userId = await t.run((ctx) =>
    ctx.db.insert('users', { email: `${name.toLocaleLowerCase('tr-TR')}@example.com` }),
  );
  const playerId = await t.run((ctx) =>
    ctx.db.insert('players', {
      userId,
      role: 'player' as const,
      displayName: name,
      username: name.toLocaleLowerCase('tr-TR'),
      avatarInitials: name.slice(0, 2).toUpperCase(),
      city: 'İstanbul',
      balance: 1_000_000,
      xp: 0,
      level: 5,
      levelTitle: 'Sürücü',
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
    }),
  );
  return {
    playerId,
    client: t.withIdentity({ subject: userId }),
  };
}

async function setup(source: 'listing' | 'consignment' | 'trade' = 'listing') {
  const t = convexTest(schema, modules);
  const buyer = await createPlayer(t, `Alici-${source}`);
  const seller = await createPlayer(t, `Satici-${source}`);
  const transactionId = await t.run((ctx) =>
    ctx.db.insert('transactions', {
      listingGameId: `listing-${source}`,
      vehicleGameId: `vehicle-${source}`,
      buyerType: 'player',
      buyerId: buyer.playerId,
      buyerName: `Alici-${source}`,
      sellerType: 'player',
      sellerId: seller.playerId,
      sellerName: `Satici-${source}`,
      price: 750_000,
      source,
      completedAt: Date.now(),
    }),
  );
  return { t, buyer, seller, transactionId };
}

describe('satın alma sonrası değerlendirme', () => {
  it.each([1, 3, 5])('only stores tags compatible with %s stars', async (rating) => {
    const { t, buyer, transactionId } = await setup();
    const id = await buyer.client.mutation(api.reviews.submitReview, {
      transactionId, rating, tagIds: ['poor_communication', 'average_experience', 'reliable', 'invalid'],
    });
    const review = await t.run((ctx) => ctx.db.get(id));
    expect(review?.tagIds).toEqual([rating === 1 ? 'poor_communication' : rating === 3 ? 'average_experience' : 'reliable']);
  });
  it('yinelenen gönderimi tek değerlendirme ve tek itibar artışı olarak işler', async () => {
    const fixture = await setup();
    const input = {
      transactionId: fixture.transactionId,
      rating: 4,
      tagIds: ['reliable', 'reliable', 'invalid'],
    };

    const [firstId, secondId] = await Promise.all([
      fixture.buyer.client.mutation(api.reviews.submitReview, input),
      fixture.buyer.client.mutation(api.reviews.submitReview, input),
    ]);

    expect(secondId).toBe(firstId);
    const result = await fixture.t.run(async (ctx) => ({
      reviews: await ctx.db
        .query('reviews')
        .withIndex('by_transaction', (q) => q.eq('transactionId', fixture.transactionId))
        .take(5),
      seller: await ctx.db.get(fixture.seller.playerId),
    }));
    expect(result.reviews).toHaveLength(1);
    expect(result.reviews[0]?.tagIds).toEqual(['reliable']);
    expect(result.seller?.reputationReviewCount).toBe(1);
    expect(result.seller?.reputationRating).toBe(4);
  });

  it('sonra değerlendir seçimini kalıcı tutar ama değerlendirme hakkını korur', async () => {
    const fixture = await setup();

    const first = await fixture.buyer.client.mutation(api.reviews.dismissPrompt, {
      transactionId: fixture.transactionId,
    });
    const second = await fixture.buyer.client.mutation(api.reviews.dismissPrompt, {
      transactionId: fixture.transactionId,
    });
    expect(second).toBe(first);

    const reviewId = await fixture.buyer.client.mutation(api.reviews.submitReview, {
      transactionId: fixture.transactionId,
      rating: 5,
      tagIds: [],
    });
    expect(reviewId).toBeTruthy();
  });

  it('alıcı zaten değerlendirdiyse satıcının tekrar istemesine izin vermez', async () => {
    const fixture = await setup();
    await fixture.buyer.client.mutation(api.reviews.submitReview, {
      transactionId: fixture.transactionId,
      rating: 5,
      tagIds: [],
    });

    await expect(
      fixture.seller.client.mutation(api.reviews.requestReview, {
        transactionId: fixture.transactionId,
      }),
    ).rejects.toThrow('zaten değerlendirdi');
  });

  it('konsinye satışın gerçek araç sahibini değerlendirmeye izin verir', async () => {
    const fixture = await setup('consignment');
    await expect(
      fixture.buyer.client.mutation(api.reviews.submitReview, {
        transactionId: fixture.transactionId,
        rating: 5,
        tagIds: ['accurate_listing'],
      }),
    ).resolves.toBeTruthy();
  });

  it('takas ve sistem satıcısı işlemlerini değerlendirmeye kapatır', async () => {
    const trade = await setup('trade');
    await expect(
      trade.buyer.client.mutation(api.reviews.submitReview, {
        transactionId: trade.transactionId,
        rating: 5,
        tagIds: [],
      }),
    ).rejects.toThrow('uygun değil');

    const listing = await setup();
    await listing.t.run((ctx) =>
      ctx.db.patch(listing.transactionId, {
        sellerType: 'system',
        sellerId: 'system-market',
        sellerName: 'Sistem Pazarı',
      }),
    );
    await expect(
      listing.buyer.client.mutation(api.reviews.submitReview, {
        transactionId: listing.transactionId,
        rating: 5,
        tagIds: [],
      }),
    ).rejects.toThrow('uygun değil');
  });
});

it('finds an existing review beyond 250 historical reviews without exposing another reviewer', async () => {
  const { t, buyer, seller, transactionId } = await setup();
  await t.run(async ctx => {
    for (let i = 0; i < 251; i++) await ctx.db.insert('reviews', {
      transactionId: `old-${i}`, vehicleGameId: 'car', reviewerId: buyer.playerId, reviewerName: 'Buyer',
      revieweeId: seller.playerId, revieweeName: 'Seller', rating: 5, tagIds: [], createdAt: i,
    });
    await ctx.db.insert('reviews', { transactionId, vehicleGameId: 'car', reviewerId: buyer.playerId, reviewerName: 'Buyer',
      revieweeId: seller.playerId, revieweeName: 'Seller', rating: 5, tagIds: [], createdAt: 300 });
  });
  expect(await buyer.client.query(api.reviews.myGivenTransactionIds, {})).not.toContain(transactionId);
  expect(await buyer.client.query(api.reviews.mineForTransaction, { transactionId })).toBe(true);
  expect(await seller.client.query(api.reviews.mineForTransaction, { transactionId })).toBe(false);
});
