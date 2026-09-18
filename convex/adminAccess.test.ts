import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';

const playerDoc = (userId: Id<'users'>) => ({ userId, role: 'owner' as const, displayName: 'Owner', username: 'owner', avatarInitials: 'OW', city: 'İstanbul', balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now() });

describe('admin access codes', () => {
  it('locks after five wrong codes and grants a 30 minute one-use session', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      return { userId, playerId, authSessionId };
    });
    const actor = { ...ids, role: 'owner' as const };
    const now = 1_000_000;
    await t.mutation(internal.adminAccess.replaceCode, { actor, codeHash: 'correct', now, expiresAt: now + 120_000 });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const result = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'wrong', now: now + attempt });
      expect(result.ok).toBe(false);
      expect(result.lockedUntil).toBeUndefined();
    }
    const locked = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'wrong', now: now + 4 });
    expect(locked.lockedUntil).toBe(now + 4 + 60_000);
    const blockedCorrect = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'correct', now: now + 10 });
    expect(blockedCorrect.ok).toBe(false);
    const accepted = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'correct', now: now + 60_005 });
    expect(accepted.ok).toBe(true);
    expect(accepted.verifiedUntil).toBe(now + 60_005 + 30 * 60_000);
    const reused = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'correct', now: now + 60_006 });
    expect(reused.ok).toBe(false);
  });

  it('does not allow a fresh auth session to bypass the account lock', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      const secondAuthSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      return { userId, playerId, authSessionId, secondAuthSessionId };
    });
    const actor = { userId: ids.userId, playerId: ids.playerId, authSessionId: ids.authSessionId, role: 'owner' as const };
    const now = 2_000_000;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'wrong', now: now + attempt });
    }
    const secondActor = { ...actor, authSessionId: ids.secondAuthSessionId };
    const blocked = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor: secondActor, codeHash: 'wrong', now: now + 10 });
    expect(blocked.lockedUntil).toBe(now + 4 + 60_000);
    expect(blocked.attemptsRemaining).toBe(0);
  });

  it('does not let an admin portal session generate its own mobile access code', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      await ctx.db.insert('adminPortalAuthSessions', {
        userId,
        authSessionId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
      return { userId, playerId, authSessionId };
    });
    const portal = t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` });
    await expect(portal.action(api.adminAccess.generateCode, {})).rejects.toThrow('yalnızca mobil uygulamadan');
  });

  it('does not let a mobile session redeem an administrator access code', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      return { userId, authSessionId };
    });
    const mobile = t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` });

    await expect(mobile.action(api.adminAccess.redeemCode, { code: '12345678' }))
      .rejects.toThrow('yalnızca web yönetim panelinde');
  });

  it('materializes portal-session expiry and keeps repeated expiry idempotent', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      const expiresAt = Date.now() - 1;
      const markerId = await ctx.db.insert('adminPortalAuthSessions', {
        userId,
        authSessionId,
        expiresAt,
        createdAt: Date.now() - 3_600_000,
        active: true,
      });
      return { userId, authSessionId, markerId, expiresAt };
    });
    const expiredPortal = t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` });

    const portalArgs = { userId: ids.userId, authSessionId: ids.authSessionId };
    expect(await t.query(internal.adminPortalSessions.isPortalSession, portalArgs)).toBe(true);
    await t.mutation(internal.adminPortalSessions.expire, {
      markerId: ids.markerId,
      expectedExpiresAt: ids.expiresAt,
    });
    await t.mutation(internal.adminPortalSessions.expire, {
      markerId: ids.markerId,
      expectedExpiresAt: ids.expiresAt,
    });
    expect(await t.query(internal.adminPortalSessions.isPortalSession, portalArgs)).toBe(false);
    await t.run(async (ctx) => {
      expect(await ctx.db.get(ids.markerId)).toMatchObject({ active: false, expiredAt: expect.any(Number) });
    });
    await expect(expiredPortal.action(api.adminAccess.redeemCode, { code: '12345678' }))
      .rejects.toThrow('yalnızca web yönetim panelinde');
  });

  it('renews web access without letting the old expiry callback revoke the new session', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      return { userId, playerId, authSessionId };
    });
    const actor = { ...ids, role: 'owner' as const };
    const now = Date.now();
    await t.mutation(internal.adminAccess.replaceCode, { actor, codeHash: 'first', now, expiresAt: now + 120_000 });
    const first = await t.mutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: 'first', now });
    const oldSession = await t.run(async (ctx) => ctx.db.query('adminWebSessions')
      .withIndex('by_session', (q) => q.eq('authSessionId', ids.authSessionId)).unique());
    if (!oldSession || !first.verifiedUntil) throw new Error('First web session was not created');

    await t.mutation(internal.adminAccess.replaceCode, {
      actor,
      codeHash: 'renewed',
      now: now + 1_000,
      expiresAt: now + 121_000,
    });
    const renewed = await t.mutation(internal.adminAccess.redeemCodeCommit, {
      actor,
      codeHash: 'renewed',
      now: now + 1_000,
    });
    await t.mutation(internal.adminAccess.expireWebSession, {
      webSessionId: oldSession._id,
      expectedVerifiedUntil: first.verifiedUntil,
    });

    await t.run(async (ctx) => {
      const sessions = await ctx.db.query('adminWebSessions')
        .withIndex('by_session', (q) => q.eq('authSessionId', ids.authSessionId)).collect();
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({ active: true, verifiedUntil: renewed.verifiedUntil });
    });
  });

  it('keeps support data behind the second factor for portal sessions', async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDoc(userId));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      await ctx.db.insert('adminPortalAuthSessions', { userId, authSessionId, expiresAt: Date.now() + 3_600_000, createdAt: Date.now() });
      const requesterUserId = await ctx.db.insert('users', {});
      const requesterId = await ctx.db.insert('players', { ...playerDoc(requesterUserId), role: 'player', username: 'requester' });
      await ctx.db.insert('supportThreads', {
        playerId: requesterId,
        playerName: 'Requester',
        status: 'open',
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      return { userId, playerId, authSessionId };
    });
    const portal = t.withIdentity({ subject: `${ids.userId}|${ids.authSessionId}` });
    expect((await portal.query(api.support.allThreadsPaged, { paginationOpts: { cursor: null, numItems: 20 } })).page).toEqual([]);
    await t.run((ctx) => ctx.db.insert('adminWebSessions', {
      playerId: ids.playerId,
      authSessionId: ids.authSessionId,
      verifiedAt: Date.now(),
      verifiedUntil: Date.now() + 60_000,
    }));
    expect((await portal.query(api.support.allThreadsPaged, { paginationOpts: { cursor: null, numItems: 20 } })).page).toHaveLength(1);
  });
});
