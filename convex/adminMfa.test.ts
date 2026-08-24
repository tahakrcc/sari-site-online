import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateTotp,
  hashRecoveryCode,
  verifyTotp,
} from './lib/totp';

const modules = import.meta.glob('./**/*.*s');
const TEST_KEY = 'test-only-mfa-encryption-key-32-bytes-minimum';
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

function playerDocument(userId: Id<'users'>, role: 'player' | 'admin' | 'owner', username: string = role) {
  return {
    userId,
    role,
    username,
    displayName: username,
    avatarInitials: 'TS',
    avatarStyle: 'driver',
    unlockedAvatarStyles: ['driver'],
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Başlangıç',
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
  };
}

describe('TOTP and MFA crypto', () => {
  it('matches the RFC 6238 SHA-1 vector and accepts the configured time window', async () => {
    expect(await generateTotp(RFC_SECRET, 59_000, 8)).toBe('94287082');
    expect(await generateTotp(RFC_SECRET, 59_000)).toBe('287082');
    expect(await verifyTotp(RFC_SECRET, '287082', 59_000, 0)).toBe(true);
    expect(await verifyTotp(RFC_SECRET, '000000', 59_000, 0)).toBe(false);
  });

  it('encrypts the TOTP secret and hashes recovery codes without storing plaintext', async () => {
    const encrypted = await encryptMfaSecret(RFC_SECRET, TEST_KEY);
    expect(encrypted).not.toContain(RFC_SECRET);
    expect(await decryptMfaSecret(encrypted, TEST_KEY)).toBe(RFC_SECRET);
    expect(await hashRecoveryCode('ABCD-EFGH', TEST_KEY)).toBe(await hashRecoveryCode('abcdefgh', TEST_KEY));
  });
});

describe('admin MFA authorization', () => {
  it('always creates new profiles as player regardless of username', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'admin_test' }));
    const client = t.withIdentity({ subject: userId });
    const playerId = await client.mutation(api.players.ensureProfile, {
      displayName: 'Fresh Account',
      locale: 'tr',
      termsAccepted: true,
      privacyNoticeAcknowledged: true,
    });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(playerId))?.role).toBe('player');
    });
  });

  it('denies anonymous, player and admin-without-MFA while allowing a verified owner session', async () => {
    const t = convexTest(schema, modules);
    const playerUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const ownerUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const { adminSessionId, ownerSessionId } = await t.run(async (ctx) => {
      await ctx.db.insert('players', playerDocument(playerUserId, 'player'));
      await ctx.db.insert('players', playerDocument(adminUserId, 'admin'));
      const ownerPlayerId = await ctx.db.insert('players', playerDocument(ownerUserId, 'owner'));
      const adminSessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 100_000 });
      const ownerSessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 100_000 });
      await ctx.db.insert('adminMfaCredentials', { playerId: ownerPlayerId, encryptedSecret: 'test', recoveryCodeHashes: [], enabledAt: 1, updatedAt: 1 });
      await ctx.db.insert('adminMfaSessions', { playerId: ownerPlayerId, authSessionId: ownerSessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 100_000, method: 'totp' });
      return { adminSessionId, ownerSessionId };
    });

    await expect(t.query(api.catalog.list, {})).rejects.toThrow();
    await expect(t.withIdentity({ subject: playerUserId }).query(api.catalog.list, {})).rejects.toThrow('admin');
    await expect(t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` }).query(api.catalog.list, {})).rejects.toThrow('MFA');
    await expect(t.withIdentity({ subject: `${ownerUserId}|${ownerSessionId}` }).query(api.catalog.list, {})).resolves.toEqual([]);
  });

  it('provisions exactly one first owner by immutable player id', async () => {
    const t = convexTest(schema, modules);
    const firstUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const secondUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const [firstPlayerId, secondPlayerId] = await t.run(async (ctx) => Promise.all([
      ctx.db.insert('players', playerDocument(firstUserId, 'player', 'first')),
      ctx.db.insert('players', playerDocument(secondUserId, 'player', 'second')),
    ]));

    await expect(t.mutation(internal.adminMfa.commitFirstOwner, { playerId: firstPlayerId, reason: 'initial secure provisioning' }))
      .resolves.toEqual({ userId: firstUserId, changed: true });
    await expect(t.mutation(internal.adminMfa.commitFirstOwner, { playerId: firstPlayerId, reason: 'safe retry' }))
      .resolves.toEqual({ userId: firstUserId, changed: false });
    await expect(t.mutation(internal.adminMfa.commitFirstOwner, { playerId: secondPlayerId, reason: 'takeover attempt' }))
      .rejects.toThrow('daha önce');
  });

  it('commits enrollment, consumes a recovery code once, and binds verification to the auth session', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const recoveryHash = await hashRecoveryCode('ABCD-EFGH', TEST_KEY);
    const now = Date.now();
    const { actor, enrollmentId } = await t.run(async (ctx) => {
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'owner'));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: now + 100_000 });
      const enrollmentId = await ctx.db.insert('adminMfaEnrollments', {
        playerId,
        encryptedSecret: await encryptMfaSecret(RFC_SECRET, TEST_KEY),
        recoveryCodeHashes: [recoveryHash],
        expiresAt: now + 100_000,
        createdAt: now,
      });
      return { actor: { playerId, userId, authSessionId, username: 'owner', role: 'owner' as const }, enrollmentId };
    });
    await t.mutation(internal.adminMfa.commitEnrollment, { actor, enrollmentId, verifiedAt: now });
    await expect(t.mutation(internal.adminMfa.commitChallenge, {
      actor,
      verifiedAt: now + 1,
      method: 'recovery',
      recoveryCodeHash: recoveryHash,
    })).resolves.toMatchObject({ recoveryCodesRemaining: 0 });
    await expect(t.mutation(internal.adminMfa.commitChallenge, {
      actor,
      verifiedAt: now + 2,
      method: 'recovery',
      recoveryCodeHash: recoveryHash,
    })).rejects.toThrow('kullanılmış');
  });

  it('locks an MFA session after five attempts and clears the counter on success', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const actor = await t.run(async (ctx) => {
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'admin'));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 100_000 });
      return { playerId, userId, authSessionId, username: 'admin', role: 'admin' as const };
    });
    const now = Date.now();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(t.mutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'challenge', now: now + attempt }))
        .resolves.toEqual({ remaining: 4 - attempt });
    }
    await expect(t.mutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'challenge', now: now + 6 }))
      .rejects.toThrow('Çok fazla');
    await t.mutation(internal.adminMfa.resetMfaAttempts, { actor, action: 'challenge' });
    await expect(t.mutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'challenge', now: now + 7 }))
      .resolves.toEqual({ remaining: 4 });
  });

  it('bounds password-confirmed enrollment starts to three attempts per window', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) => ctx.db.insert('users', {}));
    const actor = await t.run(async (ctx) => {
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'owner'));
      const authSessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 100_000 });
      return { playerId, userId, authSessionId, username: 'owner', role: 'owner' as const };
    });
    const now = Date.now();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await t.mutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'enrollment_start', now: now + attempt });
    }
    await expect(t.mutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'enrollment_start', now: now + 4 }))
      .rejects.toThrow('Çok fazla');
  });

  it('allows only a verified owner to change roles, protects owner invariants, and revokes target sessions', async () => {
    const t = convexTest(schema, modules);
    const ownerUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const adminUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const targetUserId = await t.run((ctx) => ctx.db.insert('users', {}));
    const setup = await t.run(async (ctx) => {
      const ownerPlayerId = await ctx.db.insert('players', playerDocument(ownerUserId, 'owner'));
      const adminPlayerId = await ctx.db.insert('players', playerDocument(adminUserId, 'admin'));
      const targetPlayerId = await ctx.db.insert('players', playerDocument(targetUserId, 'player'));
      const ownerSessionId = await ctx.db.insert('authSessions', { userId: ownerUserId, expirationTime: Date.now() + 100_000 });
      const adminSessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 100_000 });
      const targetSessionId = await ctx.db.insert('authSessions', { userId: targetUserId, expirationTime: Date.now() + 100_000 });
      for (const [playerId, sessionId] of [[ownerPlayerId, ownerSessionId], [adminPlayerId, adminSessionId]] as const) {
        await ctx.db.insert('adminMfaCredentials', { playerId, encryptedSecret: 'test', recoveryCodeHashes: [], enabledAt: 1, updatedAt: 1 });
        await ctx.db.insert('adminMfaSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 100_000, method: 'totp' });
      }
      return { ownerPlayerId, targetPlayerId, ownerSessionId, adminSessionId, targetSessionId };
    });
    const admin = t.withIdentity({ subject: `${adminUserId}|${setup.adminSessionId}` });
    await expect(admin.action(api.adminMfa.setRole, { playerId: setup.targetPlayerId, role: 'admin', reason: 'unauthorized promotion' }))
      .rejects.toThrow('owner');

    const owner = t.withIdentity({ subject: `${ownerUserId}|${setup.ownerSessionId}` });
    await expect(owner.action(api.adminMfa.setRole, { playerId: setup.ownerPlayerId, role: 'player', reason: 'self demotion' }))
      .rejects.toThrow('son owner');
    await t.run(async (ctx) => {
      const secondOwnerUserId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDocument(secondOwnerUserId, 'owner', 'second_owner'));
    });
    await expect(owner.action(api.adminMfa.setRole, { playerId: setup.ownerPlayerId, role: 'player', reason: 'self demotion retry' }))
      .rejects.toThrow('kendi rolünü');
    await expect(owner.action(api.adminMfa.setRole, { playerId: setup.targetPlayerId, role: 'admin', reason: 'support team assignment' }))
      .resolves.toEqual({ role: 'admin', changed: true });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(setup.targetSessionId)).toBeNull();
      expect((await ctx.db.get(setup.targetPlayerId))?.role).toBe('admin');
      expect(await ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', setup.targetPlayerId)).unique()).toMatchObject({ action: 'set_role' });
    });
  });
});
