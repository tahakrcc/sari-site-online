import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

const listingDoc = (gameId: string, sellerId: string, status: 'active' | 'closed') => ({
  gameId,
  vehicleGameId: `vehicle-${gameId}`,
  title: `Test ${gameId}`,
  brand: 'Aurin',
  model: 'A4',
  trim: 'Premium',
  year: 2025,
  mileage: 10_000,
  price: 1_500_000,
  location: 'İstanbul',
  sellerType: 'player' as const,
  sellerId,
  sellerName: 'Satıcı',
  sellerRating: 5,
  status,
  fuel: 'Benzin',
  transmission: 'Otomatik',
  color: 'Sarı',
  postedAtLabel: 'Şimdi',
  publishedAt: Date.now(),
});

describe('favorites listing state', () => {
  it.each(['outgoing', 'incoming'])('marks %s blocked sellers unavailable and joins alarms beyond the first page', async (direction) => {
    const t = convexTest(schema, modules);
    const data = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'joined@example.com' });
      const sellerUser = await ctx.db.insert('users', { email: 'joined-seller@example.com' });
      const base = {
        role: 'player' as const, city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni',
        reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
        totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: 1,
      };
      const playerId = await ctx.db.insert('players', { ...base, userId, username: 'joined', displayName: 'Alıcı', avatarInitials: 'AL' });
      const sellerId = await ctx.db.insert('players', { ...base, userId: sellerUser, username: 'joinedSeller', displayName: 'Satıcı', avatarInitials: 'SA' });
      await ctx.db.insert('listings', listingDoc('joined', sellerId, 'active'));
      await ctx.db.insert('favorites', { playerId, listingGameId: 'joined', vehicleGameId: 'vehicle-joined', title: 'Test', priceAtSave: 1_500_000, savedAt: 1 });
      for (let i = 0; i < 105; i++) {
        await ctx.db.insert('priceAlerts', { playerId, listingGameId: i === 0 ? 'joined' : `other-${i}`, vehicleGameId: 'v', title: 'Test', targetPrice: 900_000, active: true, createdAt: i });
      }
      const blockId = await ctx.db.insert('playerBlocks', {
        blockerId: direction === 'outgoing' ? playerId : sellerId,
        blockedId: direction === 'outgoing' ? sellerId : playerId, createdAt: 1,
      });
      return { userId, blockId };
    });
    const viewer = t.withIdentity({ subject: data.userId });
    const args = { paginationOpts: { numItems: 30, cursor: null } };
    const result = await viewer.query(api.watchlist.myFavoritesPaged, args);
    expect(result.page[0]).toMatchObject({ status: 'blocked', canOpen: false, photoUrls: [], priceAlert: { active: true, targetPrice: 900_000 } });
    expect(result.page[0].currentPrice).toBeUndefined();
    const alerts = await viewer.query(api.watchlist.myAlertsPaged, args);
    expect(alerts.page.some(a => a.listingId === 'joined')).toBe(false);
    expect(await viewer.query(api.watchlist.myPriceAlertForListing, { listingGameId: 'joined' })).toMatchObject({ targetPrice: 900_000 });
    await t.run(ctx => ctx.db.delete(data.blockId));
    expect((await viewer.query(api.watchlist.myFavoritesPaged, args)).page[0]).toMatchObject({ status: 'active', canOpen: true });
  });
  it('returns active, sold and removed labels from the real listing lifecycle', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'favorite@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId,
        role: 'player',
        displayName: 'Favori Oyuncusu',
        username: 'favori_oyuncusu',
        avatarInitials: 'FO',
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
        createdAt: Date.now(),
      });
      for (const [gameId, status] of [['active-favorite', 'active'], ['sold-favorite', 'closed'], ['removed-favorite', 'closed']] as const) {
        await ctx.db.insert('listings', listingDoc(gameId, playerId, status));
        await ctx.db.insert('favorites', {
          playerId,
          listingGameId: gameId,
          vehicleGameId: `vehicle-${gameId}`,
          title: `Test ${gameId}`,
          priceAtSave: 1_500_000,
          savedAt: Date.now(),
        });
      }
      await ctx.db.insert('transactions', {
        listingGameId: 'sold-favorite',
        vehicleGameId: 'vehicle-sold-favorite',
        buyerType: 'system',
        buyerId: 'system-market',
        buyerName: 'Sistem',
        sellerType: 'player',
        sellerId: playerId,
        sellerName: 'Satıcı',
        price: 1_500_000,
        source: 'listing',
        completedAt: Date.now(),
      });
      return { userId };
    });

    const result = await t.withIdentity({ subject: data.userId }).query(api.watchlist.myFavoritesPaged, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    const favoriteStates = await Promise.all(['active-favorite', 'sold-favorite', 'removed-favorite'].map((listingGameId) =>
      t.withIdentity({ subject: data.userId }).query(api.watchlist.isFavorite, { listingGameId })));
    expect(favoriteStates).toEqual([true, true, true]);
    expect(Object.fromEntries(result.page.map((favorite) => [favorite.listingId, favorite.status]))).toEqual({
      'active-favorite': 'active',
      'sold-favorite': 'sold',
      'removed-favorite': 'removed',
    });
    expect(result.page.every((favorite) => favorite.canOpen)).toBe(true);
  });

  it('keeps a favorite when its owner removes the listing', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'owner@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'Sahip', username: 'sahip', avatarInitials: 'SA', city: 'İstanbul', balance: 1_000_000,
        xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
        successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
      });
      await ctx.db.insert('listings', listingDoc('owner-removed', playerId, 'active'));
      await ctx.db.insert('favorites', { playerId, listingGameId: 'owner-removed', vehicleGameId: 'vehicle-owner-removed', title: 'Test', priceAtSave: 1_500_000, savedAt: Date.now() });
      return { userId };
    });
    const owner = t.withIdentity({ subject: data.userId });
    await owner.mutation(api.listings.remove, { gameId: 'owner-removed' });
    const result = await owner.query(api.watchlist.myFavoritesPaged, { paginationOpts: { numItems: 10, cursor: null } });
    expect(result.page).toHaveLength(1);
    expect(result.page[0].status).toBe('removed');
  });

  it('notifies favoriting players only when the price drops', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const sellerUserId = await ctx.db.insert('users', { email: 'seller@example.com' });
      const watcherUserId = await ctx.db.insert('users', { email: 'watcher@example.com' });
      const basePlayer = {
        role: 'player' as const, city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0,
        reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [], createdAt: Date.now(),
      };
      const sellerId = await ctx.db.insert('players', { ...basePlayer, userId: sellerUserId, displayName: 'Satıcı', username: 'satici', avatarInitials: 'SA' });
      const watcherId = await ctx.db.insert('players', { ...basePlayer, userId: watcherUserId, displayName: 'Takipçi', username: 'takipci', avatarInitials: 'TA' });
      await ctx.db.insert('listings', listingDoc('price-drop', sellerId, 'active'));
      await ctx.db.insert('favorites', { playerId: watcherId, listingGameId: 'price-drop', vehicleGameId: 'vehicle-price-drop', title: 'Aurin A4', priceAtSave: 1_500_000, savedAt: Date.now() });
      return { sellerUserId, watcherId };
    });
    const seller = t.withIdentity({ subject: data.sellerUserId });
    await seller.mutation(api.listings.updatePrice, { gameId: 'price-drop', newPrice: 1_600_000 });
    await seller.mutation(api.listings.updatePrice, { gameId: 'price-drop', newPrice: 1_400_000 });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      const notifications = await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', data.watcherId)).collect();
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({ type: 'price_drop', listingGameId: 'price-drop', title: 'Favori araç ucuzladı' });
    });
  });

  it('triggers only active price alerts whose target was reached', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const sellerUserId = await ctx.db.insert('users', { email: 'alert-seller@example.com' });
      const watcherUserId = await ctx.db.insert('users', { email: 'alert-watcher@example.com' });
      const basePlayer = {
        role: 'player' as const, city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0,
        reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [], createdAt: Date.now(),
      };
      const sellerId = await ctx.db.insert('players', { ...basePlayer, userId: sellerUserId, displayName: 'Satıcı', username: 'alert_satici', avatarInitials: 'SA' });
      const watcherId = await ctx.db.insert('players', { ...basePlayer, userId: watcherUserId, displayName: 'Takipçi', username: 'alert_takipci', avatarInitials: 'TA' });
      await ctx.db.insert('listings', listingDoc('alert-price-drop', sellerId, 'active'));
      const reachedId = await ctx.db.insert('priceAlerts', {
        playerId: watcherId, listingGameId: 'alert-price-drop', vehicleGameId: 'vehicle-alert-price-drop', title: 'Aurin A4',
        targetPrice: 1_450_000, active: true, createdAt: Date.now(),
      });
      const unreachedId = await ctx.db.insert('priceAlerts', {
        playerId: watcherId, listingGameId: 'alert-price-drop', vehicleGameId: 'vehicle-alert-price-drop', title: 'Aurin A4',
        targetPrice: 1_300_000, active: true, createdAt: Date.now(),
      });
      const inactiveId = await ctx.db.insert('priceAlerts', {
        playerId: watcherId, listingGameId: 'alert-price-drop', vehicleGameId: 'vehicle-alert-price-drop', title: 'Aurin A4',
        targetPrice: 1_450_000, active: false, createdAt: Date.now(),
      });
      return { sellerUserId, watcherId, reachedId, unreachedId, inactiveId };
    });

    await t.withIdentity({ subject: data.sellerUserId }).mutation(api.listings.updatePrice, {
      gameId: 'alert-price-drop',
      newPrice: 1_400_000,
    });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const reached = await ctx.db.get(data.reachedId);
      const unreached = await ctx.db.get(data.unreachedId);
      const inactive = await ctx.db.get(data.inactiveId);
      const notifications = await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', data.watcherId)).collect();
      expect(reached?.active).toBe(false);
      expect(reached?.triggeredAt).toBeTypeOf('number');
      expect(unreached?.active).toBe(true);
      expect(inactive?.active).toBe(false);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]?.type).toBe('price_drop');
    });
  });

  it('finishes 1.000+ alert/favorite recipients and gallery followers in durable pages', async () => {
    const t = convexTest(schema, modules);
    const TOTAL = 1_001;
    const GALLERY_FOLLOWERS = 121;
    const data = await t.run(async (ctx) => {
      const sellerUserId = await ctx.db.insert('users', { email: 'scale-seller@example.com' });
      const recipientUserId = await ctx.db.insert('users', { email: 'scale-recipients@example.com' });
      const sellerId = await ctx.db.insert('players', {
        userId: sellerUserId,
        role: 'player',
        displayName: 'Büyük Galeri',
        username: 'buyuk_galeri',
        avatarInitials: 'BG',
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
        followerCount: GALLERY_FOLLOWERS,
        followingPlayerIds: [],
        achievements: [],
        profileFrame: 'standard',
        unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [],
        gallery: {
          id: 'scale-gallery',
          name: 'Büyük Galeri',
          slug: 'buyuk-galeri',
          description: 'Fan-out testi',
          foundedAt: Date.now(),
          theme: 'classic',
        },
        createdAt: Date.now(),
      });
      await ctx.db.insert('listings', listingDoc('scale-price-drop', sellerId, 'active'));
      await ctx.db.insert('listings', listingDoc('scale-listing-close', sellerId, 'active'));
      return { sellerUserId, recipientUserId, sellerId };
    });

    for (let offset = 0; offset < TOTAL; offset += 25) {
      await t.run(async (ctx) => {
        for (let index = offset; index < Math.min(offset + 25, TOTAL); index += 1) {
          const playerId = await ctx.db.insert('players', {
            userId: data.recipientUserId,
            role: 'player',
            displayName: `Alıcı ${index}`,
            username: `scale_alici_${index}`,
            avatarInitials: 'AL',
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
            createdAt: Date.now(),
          });
          await ctx.db.insert('favorites', {
            playerId,
            listingGameId: 'scale-price-drop',
            vehicleGameId: 'vehicle-scale-price-drop',
            title: 'Aurin A4',
            priceAtSave: 1_500_000,
            savedAt: Date.now(),
          });
          await ctx.db.insert('priceAlerts', {
            playerId,
            listingGameId: 'scale-price-drop',
            vehicleGameId: 'vehicle-scale-price-drop',
            title: 'Aurin A4',
            targetPrice: 1_450_000,
            active: true,
            createdAt: Date.now(),
          });
          if (index < GALLERY_FOLLOWERS) {
            await ctx.db.insert('playerFollows', {
              followerId: playerId,
              followedId: data.sellerId,
              createdAt: Date.now(),
            });
            await ctx.db.insert('favorites', {
              playerId,
              listingGameId: 'scale-listing-close',
              vehicleGameId: 'vehicle-scale-listing-close',
              title: 'Kapanacak Aurin A4',
              priceAtSave: 1_500_000,
              savedAt: Date.now(),
            });
          }
        }
      });
    }

    await t.withIdentity({ subject: data.sellerUserId }).mutation(api.listings.updatePrice, {
      gameId: 'scale-price-drop',
      newPrice: 1_400_000,
    });
    for (let pass = 0; pass < 3; pass += 1) {
      await t.finishAllScheduledFunctions(() => undefined);
    }
    await t.withIdentity({ subject: data.sellerUserId }).mutation(api.listings.remove, {
      gameId: 'scale-listing-close',
    });
    for (let pass = 0; pass < 3; pass += 1) {
      await t.finishAllScheduledFunctions(() => undefined);
    }

    const jobIds = await t.run(async (ctx) => {
      const alerts = await ctx.db.query('priceAlerts').withIndex('by_listing', (q) => q.eq('listingGameId', 'scale-price-drop')).collect();
      const notifications = await ctx.db.query('notifications').collect();
      const jobs = await ctx.db.query('notificationFanoutJobs').collect();
      expect(alerts).toHaveLength(TOTAL);
      expect(alerts.every((alert) => !alert.active && alert.triggeredByFanoutJobId)).toBe(true);
      expect(notifications.filter((notification) => notification.title === 'Fiyat alarmı tetiklendi')).toHaveLength(TOTAL);
      expect(notifications.filter((notification) => notification.type === 'gallery_update')).toHaveLength(GALLERY_FOLLOWERS);
      expect(notifications.filter((notification) => notification.type === 'favorite_sold')).toHaveLength(GALLERY_FOLLOWERS);
      expect(notifications.filter((notification) => notification.title === 'Favori araç ucuzladı')).toHaveLength(0);
      expect(jobs).toHaveLength(2);
      const priceJob = jobs.find((job) => job.kind === 'price_drop');
      const closeJob = jobs.find((job) => job.kind === 'listing_closed');
      expect(priceJob).toMatchObject({ status: 'completed', phase: 'followers' });
      expect(priceJob?.processed).toBe(TOTAL * 2 + GALLERY_FOLLOWERS);
      expect(priceJob?.notified).toBe(TOTAL + GALLERY_FOLLOWERS);
      expect(closeJob).toMatchObject({ status: 'completed', phase: 'favorites' });
      expect(closeJob?.processed).toBe(GALLERY_FOLLOWERS);
      expect(closeJob?.notified).toBe(GALLERY_FOLLOWERS);
      if (!priceJob || !closeJob) throw new Error('Fan-out işleri oluşmadı.');
      return { priceJobId: priceJob._id, closeJobId: closeJob._id };
    });

    // Tamamlanmış bir iş yeniden çağrılsa bile bildirim çoğalmamalı.
    await t.mutation(internal.lib.notificationFanout.process, { jobId: jobIds.priceJobId });
    await t.mutation(internal.lib.notificationFanout.process, { jobId: jobIds.closeJobId });
    await t.run(async (ctx) => {
      const notifications = await ctx.db.query('notifications').collect();
      expect(notifications.filter((notification) => notification.title === 'Fiyat alarmı tetiklendi')).toHaveLength(TOTAL);
      expect(notifications.filter((notification) => notification.type === 'favorite_sold')).toHaveLength(GALLERY_FOLLOWERS);
    });
  }, 60_000);

  it('recovers a stale fan-out job from its persisted cursor', async () => {
    const t = convexTest(schema, modules);
    const { jobId, watcherId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'recovery@example.com' });
      const watcherId = await ctx.db.insert('players', {
        userId,
        role: 'player',
        displayName: 'Kurtarma Takipçisi',
        username: 'kurtarma_takipcisi',
        avatarInitials: 'KT',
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
        createdAt: Date.now(),
      });
      await ctx.db.insert('favorites', {
        playerId: watcherId,
        listingGameId: 'recovery-listing',
        vehicleGameId: 'vehicle-recovery-listing',
        title: 'Kurtarılacak İlan',
        priceAtSave: 1_500_000,
        savedAt: Date.now(),
      });
      const staleAt = Date.now() - 10 * 60 * 1000;
      const jobId = await ctx.db.insert('notificationFanoutJobs', {
        kind: 'listing_closed',
        phase: 'favorites',
        status: 'running',
        listingGameId: 'recovery-listing',
        vehicleGameId: 'vehicle-recovery-listing',
        eventAt: staleAt,
        processed: 0,
        notified: 0,
        retryCount: 0,
        createdAt: staleAt,
        updatedAt: staleAt,
      });
      return { jobId, watcherId };
    });

    const recovered = await t.mutation(internal.lib.notificationFanout.recoverStale, {});
    expect(recovered).toEqual({ recovered: 1, failed: 0 });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const job = await ctx.db.get(jobId);
      const notifications = await ctx.db
        .query('notifications')
        .withIndex('by_player', (q) => q.eq('playerId', watcherId))
        .collect();
      expect(job).toMatchObject({ status: 'completed', retryCount: 0, processed: 1, notified: 1 });
      expect(notifications).toHaveLength(1);
      expect(notifications[0]?.type).toBe('favorite_sold');
    });
  });
});
