/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');
const playerDoc = (userId: Id<'users'>, username: string, role: 'owner' | 'player') => ({
  userId, role, displayName: username, username, avatarInitials: 'TK', city: 'İstanbul', balance: 100,
  xp: 0, level: 1, levelTitle: 'Yeni Sürücü', reputationRating: 0, reputationReviewCount: 0,
  purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
  followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: ['default'],
  showcaseVehicleIds: [], createdAt: Date.now(),
});

describe('admin player management', () => {
  it('rejects a banned buyer’s pending offer and trade, including before the cleanup job runs', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', {});
      const buyerUserId = await ctx.db.insert('users', {});
      const sellerUserId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'moderator', 'owner'));
      const buyerId = await ctx.db.insert('players', playerDoc(buyerUserId, 'blocked_buyer', 'player'));
      const sellerId = await ctx.db.insert('players', playerDoc(sellerUserId, 'active_seller', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'moderation-target', brand: 'Test', model: 'Hedef', trim: 'Standart', year: 2025, mileage: 0,
        color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1000,
        lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: sellerId, ownerName: 'active_seller',
        ownershipHistory: [], createdAt: now,
      });
      const offeredVehicleId = await ctx.db.insert('vehicles', {
        gameId: 'moderation-offered', brand: 'Test', model: 'Takas', trim: 'Standart', year: 2025, mileage: 0,
        color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1000,
        lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: buyerId, ownerName: 'blocked_buyer',
        ownershipHistory: [], createdAt: now,
      });
      await ctx.db.insert('listings', {
        gameId: 'moderation-listing', vehicleGameId: 'moderation-target', brand: 'Test', model: 'Hedef', trim: 'Standart',
        year: 2025, mileage: 0, price: 1000, location: 'İstanbul', sellerType: 'player', sellerId,
        sellerName: 'active_seller', sellerRating: 0, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
        color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: now,
      });
      const offerId = await ctx.db.insert('offers', {
        listingGameId: 'moderation-listing', vehicleGameId: 'moderation-target', buyerId, buyerName: 'blocked_buyer',
        sellerType: 'player', sellerId, sellerName: 'active_seller', askingPrice: 1000, amount: 900,
        status: 'pending', events: [], createdAt: now, updatedAt: now, expiresAt: now + 60_000,
      });
      const tradeOfferId = await ctx.db.insert('tradeOffers', {
        listingGameId: 'moderation-listing', targetVehicleGameId: 'moderation-target', offeredVehicleGameId: 'moderation-offered',
        proposerId: buyerId, proposerName: 'blocked_buyer', recipientId: sellerId, recipientName: 'active_seller',
        targetVehicleTitle: 'Test Hedef', offeredVehicleTitle: 'Test Takas', targetVehicleValue: 1000, offeredVehicleValue: 1000,
        offeredVehicleScrapHistory: false, cashAmount: 0, feeEstimate: 10, status: 'pending', events: [],
        expiresAt: now + 60_000, createdAt: now, updatedAt: now,
      });
      return { ownerUserId, buyerId, sellerUserId, sessionId, offerId, tradeOfferId, offeredVehicleId };
    });
    const owner = t.withIdentity({ subject: `${data.ownerUserId}|${data.sessionId}` });
    const seller = t.withIdentity({ subject: data.sellerUserId });
    await t.run((ctx) => ctx.db.patch(data.buyerId, { banPermanent: true, banReason: 'Test banı' }));
    await expect(seller.mutation(api.offers.respond, { offerId: data.offerId, action: 'accept' })).rejects.toThrow('askıda');
    await expect(seller.mutation(api.tradeOffers.respond, { tradeOfferId: data.tradeOfferId, action: 'accept' })).rejects.toThrow('askıda');
    await t.run((ctx) => ctx.db.patch(data.buyerId, { banPermanent: undefined, banReason: undefined }));
    const ban = await owner.mutation(api.adminPanel.banPlayer, { playerId: data.buyerId, durationHours: 24, reason: 'Test banı' });
    for (let index = 0; index < 6; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(data.offerId))?.status).toBe('rejected');
      expect((await ctx.db.get(data.tradeOfferId))?.status).toBe('rejected');
      expect((await ctx.db.get(data.offeredVehicleId))?.availability?.activeTradeOfferId).toBeUndefined();
      expect((await ctx.db.get(ban.jobId))?.status).toBe('completed');
    });
  });

  it('suspends consigned listings when their real owner is banned and restores only when both parties are active', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const adminUserId = await ctx.db.insert('users', {});
      const galleryUserId = await ctx.db.insert('users', {});
      const consignorUserId = await ctx.db.insert('users', {});
      const buyerUserId = await ctx.db.insert('users', {});
      const adminId = await ctx.db.insert('players', playerDoc(adminUserId, 'admin_consign', 'owner'));
      const galleryId = await ctx.db.insert('players', playerDoc(galleryUserId, 'gallery_consign', 'player'));
      const consignorId = await ctx.db.insert('players', playerDoc(consignorUserId, 'owner_consign', 'player'));
      const buyerId = await ctx.db.insert('players', playerDoc(buyerUserId, 'buyer_consign', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'consigned-ban-vehicle', brand: 'Test', model: 'Consign', trim: 'Standart', year: 2025, mileage: 0,
        color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1000,
        lastSalePrice: 800, rarity: 'standard', ownerType: 'player', ownerId: consignorId, ownerName: 'owner_consign',
        ownershipHistory: [], createdAt: now,
      });
      const listingId = await ctx.db.insert('listings', {
        gameId: 'consigned-ban-listing', vehicleGameId: 'consigned-ban-vehicle', brand: 'Test', model: 'Consign', trim: 'Standart',
        year: 2025, mileage: 0, price: 1000, consignedById: consignorId, listedByGalleryId: galleryId,
        commissionRate: 0.1, consignmentMinimumSalePrice: 1000,
        location: 'İstanbul', sellerType: 'player', sellerId: galleryId, sellerName: 'gallery_consign', sellerRating: 0,
        status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: now,
      });
      const offerId = await ctx.db.insert('offers', {
        listingGameId: 'consigned-ban-listing', vehicleGameId: 'consigned-ban-vehicle', buyerId, buyerName: 'buyer_consign',
        sellerType: 'player', sellerId: galleryId, sellerName: 'gallery_consign', askingPrice: 1000, amount: 1000,
        status: 'pending', events: [], createdAt: now, updatedAt: now, expiresAt: now + 60_000,
      });
      return { adminUserId, galleryUserId, consignorId, galleryId, sessionId, listingId, offerId };
    });
    const admin = t.withIdentity({ subject: `${data.adminUserId}|${data.sessionId}` });
    const gallery = t.withIdentity({ subject: data.galleryUserId });
    const ban = await admin.mutation(api.adminPanel.banPlayer, { playerId: data.consignorId, durationHours: 24, reason: 'Konsinye banı' });
    await expect(gallery.mutation(api.offers.respond, { offerId: data.offerId, action: 'accept' })).rejects.toThrow('askıda');
    for (let index = 0; index < 6; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    await t.mutation(internal.offers.rejectClosedBatch, { listingGameId: 'consigned-ban-listing' });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(data.listingId))?.status).toBe('closed');
      expect((await ctx.db.get(data.listingId))?.suspendedByBanAt).toEqual(expect.any(Number));
      expect((await ctx.db.get(data.offerId))?.status).toBe('rejected');
    });
    const galleryBan = await admin.mutation(api.adminPanel.banPlayer, { playerId: data.galleryId, durationHours: 24, reason: 'Galeri banı' });
    for (let index = 0; index < 6; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: galleryBan.jobId });
    const firstRestore = await admin.mutation(api.adminPanel.unbanPlayer, { playerId: data.consignorId });
    for (let index = 0; index < 2; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: firstRestore.jobId });
    expect((await t.run((ctx) => ctx.db.get(data.listingId)))?.status).toBe('closed');
    const secondRestore = await admin.mutation(api.adminPanel.unbanPlayer, { playerId: data.galleryId });
    for (let index = 0; index < 2; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: secondRestore.jobId });
    expect((await t.run((ctx) => ctx.db.get(data.listingId)))?.status).toBe('active');
  });

  it('temporarily hides listings during a ban and restores them after unban', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', {});
      const targetUserId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'owner_ban', 'owner'));
      const targetId = await ctx.db.insert('players', playerDoc(targetUserId, 'target_ban', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      await ctx.db.insert('vehicles', {
        gameId: 'ban-vehicle', brand: 'Test', model: 'Car', trim: 'Standart', year: 2025, mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', bodyType: 'Sedan', marketValue: 1000, lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: targetId, ownerName: 'target_ban', ownershipHistory: [], createdAt: Date.now(),
      });
      const listingId = await ctx.db.insert('listings', {
        gameId: 'ban-listing', vehicleGameId: 'ban-vehicle', brand: 'Test', model: 'Car', trim: 'Standart', year: 2025, mileage: 0, price: 1000, location: 'İstanbul', sellerType: 'player', sellerId: targetId, sellerName: 'target_ban', sellerRating: 0, status: 'active', fuel: 'Benzin', transmission: 'Otomatik', color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
      });
      return { ownerUserId, targetId, sessionId, listingId };
    });
    const owner = t.withIdentity({ subject: `${setup.ownerUserId}|${setup.sessionId}` });
    const ban = await owner.mutation(api.adminPanel.banPlayer, { playerId: setup.targetId, durationHours: 24, reason: 'Kural ihlali' });
    expect(ban).toMatchObject({ success: true, queued: true });
    await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    await t.run(async (ctx) => { expect(await ctx.db.get(setup.listingId)).toMatchObject({ status: 'closed', suspendedByBanAt: expect.any(Number) }); });
    const unban = await owner.mutation(api.adminPanel.unbanPlayer, { playerId: setup.targetId });
    expect(unban).toMatchObject({ success: true, queued: true });
    await t.mutation(internal.lib.playerModerationJobs.process, { jobId: unban.jobId });
    await t.run(async (ctx) => {
      const listing = await ctx.db.get(setup.listingId);
      expect(listing?.status).toBe('active');
      expect(listing?.suspendedByBanAt).toBeUndefined();
    });
  });

  it('queues safe account deletion', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', { email: 'owner@example.com' });
      const targetUserId = await ctx.db.insert('users', { email: 'target@example.com' });
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'owner', 'owner'));
      const targetId = await ctx.db.insert('players', playerDoc(targetUserId, 'target', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'delete-offered-vehicle', brand: 'Test', model: 'Offered', trim: 'Standart', year: 2025,
        mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1000, lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: targetId,
        ownerName: 'target', ownershipHistory: [], createdAt: now,
      });
      await ctx.db.insert('vehicles', {
        gameId: 'delete-consigned-vehicle', brand: 'Test', model: 'Consigned', trim: 'Standart', year: 2025,
        mileage: 0, color: 'white', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1000, lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: targetId,
        ownerName: 'target', ownershipHistory: [], createdAt: now,
      });
      const consignedListingId = await ctx.db.insert('listings', {
        gameId: 'delete-consigned-listing', vehicleGameId: 'delete-consigned-vehicle', brand: 'Test', model: 'Consigned',
        trim: 'Standart', year: 2025, mileage: 0, price: 1000, location: 'İstanbul', sellerType: 'player',
        sellerId: ownerId, sellerName: 'owner', sellerRating: 0, status: 'active', fuel: 'Benzin',
        transmission: 'Otomatik', color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: now,
        consignedById: targetId, listedByGalleryId: ownerId, commissionRate: 0.1,
        consignmentMinimumSalePrice: 1000, description: 'Özel sahip bilgisi',
      });
      const offerId = await ctx.db.insert('offers', {
        listingGameId: 'delete-listing', vehicleGameId: 'delete-target-vehicle', buyerId: targetId, buyerName: 'target',
        sellerType: 'player', sellerId: ownerId, sellerName: 'owner', askingPrice: 1000, amount: 900,
        status: 'pending', events: [], expiresAt: now + 60_000, createdAt: now, updatedAt: now,
      });
      const tradeOfferId = await ctx.db.insert('tradeOffers', {
        listingGameId: 'delete-listing', targetVehicleGameId: 'delete-target-vehicle', offeredVehicleGameId: 'delete-offered-vehicle',
        proposerId: targetId, proposerName: 'target', recipientId: ownerId, recipientName: 'owner',
        targetVehicleTitle: 'Test Target', offeredVehicleTitle: 'Test Offered', targetVehicleValue: 1000,
        offeredVehicleValue: 1000, offeredVehicleScrapHistory: false, cashAmount: 0, feeEstimate: 10,
        status: 'pending', events: [], expiresAt: now + 60_000, createdAt: now, updatedAt: now,
      });
      return { ownerUserId, ownerId, targetUserId, targetId, sessionId, offerId, tradeOfferId, consignedListingId };
    });
    const owner = t.withIdentity({ subject: `${setup.ownerUserId}|${setup.sessionId}` });
    const target = t.withIdentity({ subject: setup.targetUserId });
    expect(await target.query(api.ads.status, {})).toMatchObject({ usedToday: 0, remainingToday: 2, dailyLimit: 2 });
    expect(await owner.mutation(api.adminPanel.deletePlayer, { playerId: setup.targetId, reason: 'Kullanıcı talebi' }))
      .toEqual({ queued: true });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(setup.targetId))?.accountStatus).toBe('deletion_pending');
      expect(await ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', setup.targetUserId)).unique()).toMatchObject({ status: 'queued' });
      expect(await ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', setup.targetId)).collect()).toHaveLength(1);
    });
    const deletionJob = await t.run((ctx) => ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', setup.targetUserId)).unique());
    if (!deletionJob?.moderationJobId) throw new Error('Moderation dependency missing');
    await t.mutation(internal.players.processAccountDeletion, { jobId: deletionJob._id });
    await t.run(async (ctx) => {
      const job = await ctx.db.get(deletionJob._id);
      const moderation = await ctx.db.get(deletionJob.moderationJobId!);
      if (job?.phase !== 'listings' && job?.phase !== undefined) expect(moderation?.status).toBe('completed');
    });
    for (let index = 0; index < 6; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: deletionJob.moderationJobId! });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(setup.offerId))?.status).toBe('rejected');
      expect((await ctx.db.get(setup.tradeOfferId))?.status).toBe('rejected');
      expect((await ctx.db.get(deletionJob.moderationJobId!))?.status).toBe('completed');
    });
    for (let index = 0; index < 3; index += 1) await t.mutation(internal.players.processAccountDeletion, { jobId: deletionJob._id });
    expect((await t.run((ctx) => ctx.db.get(deletionJob._id)))?.status).not.toBe('failed');
    await t.run(async (ctx) => {
      const listing = await ctx.db.get(setup.consignedListingId);
      expect(listing?.consignedById).toBeUndefined();
      expect(listing?.description).toBeUndefined();
      expect(listing?.status).toBe('closed');
    });
    await expect(target.query(api.ads.status, {})).rejects.toThrow();
    await expect(owner.mutation(api.adminPanel.deletePlayer, { playerId: setup.ownerId, reason: 'Olmaz' })).rejects.toThrow('Owner');
  });

  it('processes more than 500 listings through durable ban and restore jobs', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', {});
      const targetUserId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'owner_scale', 'owner'));
      const targetId = await ctx.db.insert('players', playerDoc(targetUserId, 'target_scale', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      for (let index = 0; index < 521; index += 1) {
        const vehicleGameId = `ban-scale-vehicle-${index}`;
        await ctx.db.insert('vehicles', {
          gameId: vehicleGameId, brand: 'Test', model: 'Scale', trim: 'Standart', year: 2025, mileage: 0,
          color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik', bodyType: 'Sedan',
          marketValue: 1000, lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: targetId,
          ownerName: 'target_scale', ownershipHistory: [], createdAt: Date.now(),
        });
        await ctx.db.insert('listings', {
          gameId: `ban-scale-listing-${index}`, vehicleGameId, brand: 'Test', model: 'Scale', trim: 'Standart',
          year: 2025, mileage: 0, price: 1000, location: 'İstanbul', sellerType: 'player', sellerId: targetId,
          sellerName: 'target_scale', sellerRating: 0, status: 'active', fuel: 'Benzin', transmission: 'Otomatik',
          color: 'Siyah', postedAtLabel: 'Şimdi', publishedAt: Date.now(),
        });
      }
      return { ownerUserId, targetId, sessionId };
    });
    const owner = t.withIdentity({ subject: `${setup.ownerUserId}|${setup.sessionId}` });
    const ban = await owner.mutation(api.adminPanel.banPlayer, { playerId: setup.targetId, durationHours: 24, reason: 'Ölçek testi' });
    for (let index = 0; index < 20; index += 1) {
      await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    }
    await t.run(async (ctx) => {
      const active = await ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', setup.targetId).eq('status', 'active')).take(1);
      expect(active).toHaveLength(0);
      expect(await ctx.db.get(ban.jobId)).toMatchObject({ status: 'completed', processed: 521, affected: 521 });
    });
    await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(ban.jobId)).toMatchObject({ status: 'completed', processed: 521, affected: 521 });
    });

    const unban = await owner.mutation(api.adminPanel.unbanPlayer, { playerId: setup.targetId });
    for (let index = 0; index < 20; index += 1) {
      await t.mutation(internal.lib.playerModerationJobs.process, { jobId: unban.jobId });
    }
    await t.run(async (ctx) => {
      const closed = await ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', setup.targetId).eq('status', 'closed')).take(1);
      expect(closed).toHaveLength(0);
      expect(await ctx.db.get(unban.jobId)).toMatchObject({ status: 'completed', processed: 521, affected: 521 });
    });
    await t.mutation(internal.lib.playerModerationJobs.process, { jobId: unban.jobId });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(unban.jobId)).toMatchObject({ status: 'completed', processed: 521, affected: 521 });
    });
  }, 30_000);

  it('closes more than one page of buyer offers without skipping rows as statuses change', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', {});
      const buyerUserId = await ctx.db.insert('users', {});
      const sellerUserId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'owner_many', 'owner'));
      const buyerId = await ctx.db.insert('players', playerDoc(buyerUserId, 'buyer_many', 'player'));
      const sellerId = await ctx.db.insert('players', playerDoc(sellerUserId, 'seller_many', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      const now = Date.now();
      for (let index = 0; index < 41; index += 1) {
        await ctx.db.insert('offers', {
          listingGameId: `buyer-many-${index}`, vehicleGameId: `buyer-many-car-${index}`,
          buyerId, buyerName: 'buyer_many', sellerType: 'player', sellerId, sellerName: 'seller_many',
          askingPrice: 1000, amount: 900, status: index % 2 ? 'countered' : 'pending',
          events: [], expiresAt: now + 60_000, createdAt: now, updatedAt: now + index,
        });
      }
      return { ownerUserId, buyerId, sessionId };
    });
    const owner = t.withIdentity({ subject: `${data.ownerUserId}|${data.sessionId}` });
    const ban = await owner.mutation(api.adminPanel.banPlayer, { playerId: data.buyerId, durationHours: 24, reason: 'Toplu teklif testi' });
    for (let index = 0; index < 10; index += 1) await t.mutation(internal.lib.playerModerationJobs.process, { jobId: ban.jobId });
    await t.run(async (ctx) => {
      const pending = await ctx.db.query('offers').withIndex('by_buyer_status_updatedAt', (q) => q.eq('buyerId', data.buyerId).eq('status', 'pending')).take(1);
      const countered = await ctx.db.query('offers').withIndex('by_buyer_status_updatedAt', (q) => q.eq('buyerId', data.buyerId).eq('status', 'countered')).take(1);
      expect(pending).toHaveLength(0);
      expect(countered).toHaveLength(0);
      expect(await ctx.db.get(ban.jobId)).toMatchObject({ status: 'completed', affected: 41 });
    });
  });

  it('removes every push registration through the deletion job', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const ownerUserId = await ctx.db.insert('users', {});
      const targetUserId = await ctx.db.insert('users', {});
      const ownerId = await ctx.db.insert('players', playerDoc(ownerUserId, 'owner_push', 'owner'));
      const targetId = await ctx.db.insert('players', playerDoc(targetUserId, 'target_push', 'player'));
      const sessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 60_000 });
      await ctx.db.insert('adminWebSessions', { playerId: ownerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000 });
      for (let index = 0; index < 121; index += 1) {
        await ctx.db.insert('pushTokenRegistrations', { token: `push-${index}`, playerId: targetId, createdAt: Date.now(), updatedAt: Date.now() });
      }
      return { ownerUserId, targetUserId, targetId, sessionId };
    });
    const owner = t.withIdentity({ subject: `${setup.ownerUserId}|${setup.sessionId}` });
    await owner.mutation(api.adminPanel.deletePlayer, { playerId: setup.targetId, reason: 'Kalıcı silme testi' });
    const jobId = await t.run(async (ctx) => {
      const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', setup.targetId)).collect();
      expect(registrations).toHaveLength(121);
      const job = await ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', setup.targetUserId)).unique();
      if (!job) throw new Error('Deletion job missing');
      await ctx.db.patch(job._id, { phase: 'pushRegistrations', status: 'running' });
      return job._id;
    });
    for (let index = 0; index < 3; index += 1) {
      await t.mutation(internal.players.processAccountDeletion, { jobId });
    }
    await t.run(async (ctx) => {
      const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', setup.targetId)).collect();
      expect(registrations).toHaveLength(0);
    });
  });

  it('decrements each followed player once when legacy cache and edge coexist', async () => {
    const t = convexTest(schema, modules);
    const { jobId, followedId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const followedUserId = await ctx.db.insert('users', {});
      const followedId = await ctx.db.insert('players', { ...playerDoc(followedUserId, 'followed_count', 'player'), followerCount: 2 });
      const playerId = await ctx.db.insert('players', { ...playerDoc(userId, 'deleting_follower', 'player'), followingPlayerIds: [followedId] });
      await ctx.db.insert('playerFollows', { followerId: playerId, followedId, createdAt: Date.now() });
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId, playerId, status: 'running', phase: 'legacyFollows',
        createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:follow-test',
      });
      return { jobId, followedId };
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    expect((await t.run(ctx => ctx.db.get(followedId)))?.followerCount).toBe(2);
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    expect((await t.run(ctx => ctx.db.get(followedId)))?.followerCount).toBe(1);
  });

  it('deletes an uploaded listing photo that was bound to an intent but never verified', async () => {
    const t = convexTest(schema, modules);
    const { jobId, intentId, storageId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId, 'unverified_upload', 'player'));
      const storageId = await ctx.storage.store(new Blob(['unfinished photo'], { type: 'image/jpeg' }));
      const intentId = await ctx.db.insert('listingUploadIntents', {
        playerId, token: 'unfinished-upload', storageId, uploadBoundRequired: true,
        expiresAt: Date.now() + 60_000,
      });
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId, playerId, status: 'running', phase: 'uploadIntents',
        createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:unverified-upload',
      });
      return { jobId, intentId, storageId };
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(intentId)).toBeNull();
      expect(await ctx.db.system.get('_storage', storageId)).toBeNull();
      expect((await ctx.db.get(jobId))?.phase).toBe('uploadUsage');
    });
  });

  it('deletes an unconsumed admin upload while retaining consumed media during account deletion', async () => {
    const t = convexTest(schema, modules);
    const { jobId, unconsumedId, consumedId, unconsumedStorageId, consumedStorageId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId, 'admin_upload_delete', 'owner'));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 60_000 });
      const unconsumedStorageId = await ctx.storage.store(new Blob(['abandoned admin photo'], { type: 'image/jpeg' }));
      const consumedStorageId = await ctx.storage.store(new Blob(['published admin photo'], { type: 'image/jpeg' }));
      const unconsumedId = await ctx.db.insert('adminUploadIntents', {
        adminId: playerId, authSessionId, token: 'unconsumed-admin', purpose: 'catalog_photo',
        targetKey: 'catalog-test', expiresAt: Date.now() + 60_000, storageId: unconsumedStorageId,
      });
      const consumedId = await ctx.db.insert('adminUploadIntents', {
        adminId: playerId, authSessionId, token: 'consumed-admin', purpose: 'catalog_photo',
        targetKey: 'catalog-test', expiresAt: Date.now() + 60_000, storageId: consumedStorageId,
        consumedAt: Date.now(),
      });
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId, playerId, status: 'running', phase: 'adminUploadIntents',
        createdAt: Date.now(), updatedAt: Date.now(), tombstoneId: 'deleted:admin-upload',
      });
      return { jobId, unconsumedId, consumedId, unconsumedStorageId, consumedStorageId };
    });
    await t.mutation(internal.players.processAccountDeletion, { jobId });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(unconsumedId)).toBeNull();
      expect(await ctx.db.system.get('_storage', unconsumedStorageId)).toBeNull();
      expect(await ctx.db.get(consumedId)).toBeNull();
      expect(await ctx.db.system.get('_storage', consumedStorageId)).not.toBeNull();
      expect((await ctx.db.get(jobId))?.phase).toBe('adminUploadUsage');
    });
  });

  it('removes more than 100 push registrations when a player requests deletion', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId, 'self_delete_push', 'player'));
      const counterpartyUserId = await ctx.db.insert('users', {});
      const counterpartyId = await ctx.db.insert('players', playerDoc(counterpartyUserId, 'self_delete_other', 'player'));
      const now = Date.now();
      await ctx.db.insert('vehicles', {
        gameId: 'self-delete-offered', brand: 'Test', model: 'Offered', trim: 'Standart', year: 2025,
        mileage: 0, color: 'black', colorName: 'Siyah', fuel: 'Benzin', transmission: 'Otomatik',
        marketValue: 1000, lastSalePrice: 1000, rarity: 'standard', ownerType: 'player', ownerId: playerId,
        ownerName: 'self_delete_push', ownershipHistory: [], createdAt: now,
      });
      const offerId = await ctx.db.insert('offers', {
        listingGameId: 'self-delete-listing', vehicleGameId: 'self-delete-target', buyerId: playerId,
        buyerName: 'self_delete_push', sellerType: 'player', sellerId: counterpartyId, sellerName: 'self_delete_other',
        askingPrice: 1000, amount: 900, status: 'pending', events: [], expiresAt: now + 60_000, createdAt: now, updatedAt: now,
      });
      const tradeOfferId = await ctx.db.insert('tradeOffers', {
        listingGameId: 'self-delete-listing', targetVehicleGameId: 'self-delete-target', offeredVehicleGameId: 'self-delete-offered',
        proposerId: playerId, proposerName: 'self_delete_push', recipientId: counterpartyId,
        recipientName: 'self_delete_other', targetVehicleTitle: 'Test Target', offeredVehicleTitle: 'Test Offered',
        targetVehicleValue: 1000, offeredVehicleValue: 1000, offeredVehicleScrapHistory: false,
        cashAmount: 0, feeEstimate: 10, status: 'pending', events: [], expiresAt: now + 60_000,
        createdAt: now, updatedAt: now,
      });
      for (let index = 0; index < 121; index += 1) {
        await ctx.db.insert('pushTokenRegistrations', { token: `self-push-${index}`, playerId, createdAt: Date.now(), updatedAt: Date.now() });
      }
      return { userId, playerId, offerId, tradeOfferId };
    });
    await t.withIdentity({ subject: setup.userId }).mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', setup.playerId)).collect();
      expect(registrations).toHaveLength(0);
      expect((await ctx.db.get(setup.offerId))?.status).toBe('rejected');
      expect((await ctx.db.get(setup.tradeOfferId))?.status).toBe('rejected');
    });
  });

  it('recovers a stale moderation job from its stored cursor', async () => {
    const t = convexTest(schema, modules);
    const jobId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        ...playerDoc(userId, 'recover_ban_job', 'player'),
        moderationOperationToken: 'recover-token',
      });
      return await ctx.db.insert('playerModerationJobs', {
        playerId,
        kind: 'ban',
        operationToken: 'recover-token',
        status: 'running',
        cursor: 'saved-cursor',
        processed: 80,
        affected: 60,
        retryCount: 0,
        bannedAt: Date.now() - 60_000,
        createdAt: Date.now() - 600_000,
        updatedAt: Date.now() - 600_000,
      });
    });
    await expect(t.mutation(internal.lib.playerModerationJobs.recoverStale, {})).resolves.toBe(1);
    await t.run(async (ctx) => {
      expect(await ctx.db.get(jobId)).toMatchObject({
        status: 'queued',
        cursor: 'saved-cursor',
        processed: 80,
        affected: 60,
        retryCount: 1,
      });
    });
  });
});
