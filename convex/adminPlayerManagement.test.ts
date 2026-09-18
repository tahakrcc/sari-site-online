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
      return { ownerUserId, ownerId, targetUserId, targetId, sessionId };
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

  it('removes more than 100 push registrations when a player requests deletion', async () => {
    const t = convexTest(schema, modules);
    const setup = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId, 'self_delete_push', 'player'));
      for (let index = 0; index < 121; index += 1) {
        await ctx.db.insert('pushTokenRegistrations', { token: `self-push-${index}`, playerId, createdAt: Date.now(), updatedAt: Date.now() });
      }
      return { userId, playerId };
    });
    await t.withIdentity({ subject: setup.userId }).mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => {
      const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', setup.playerId)).collect();
      expect(registrations).toHaveLength(0);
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
