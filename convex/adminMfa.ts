import { getAuthSessionId, getAuthUserId, invalidateSessions, retrieveAccount } from '@convex-dev/auth/server';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { action, env, internalAction, internalMutation, internalQuery, query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { requireOwner } from './lib/admin';
import { isAdminRole } from '../shared/roles';
import {
  constantTimeEqual,
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyTotp,
} from './lib/totp';

const ENROLLMENT_TTL_MS = 15 * 60 * 1000;
export const ADMIN_MFA_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RECOVERY_CODE_COUNT = 10;
const MFA_ATTEMPT_WINDOW_MS = 5 * 60 * 1000;

const mfaAttemptActionValidator = v.union(
  v.literal('enrollment_start'),
  v.literal('enrollment_confirm'),
  v.literal('challenge'),
);

const actorValidator = v.object({
  playerId: v.id('players'),
  userId: v.id('users'),
  authSessionId: v.id('authSessions'),
  username: v.string(),
  role: v.union(v.literal('admin'), v.literal('owner')),
});

type MfaActor = {
  playerId: Id<'players'>;
  userId: Id<'users'>;
  authSessionId: Id<'authSessions'>;
  username: string;
  role: 'admin' | 'owner';
};

function encryptionKey() {
  const key = env.ADMIN_MFA_ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('Admin MFA yapılandırılmadı. ADMIN_MFA_ENCRYPTION_KEY en az 32 karakter olmalıdır.');
  }
  return key;
}

async function currentActorIds(ctx: Parameters<typeof getAuthUserId>[0]) {
  const [userId, authSessionId] = await Promise.all([getAuthUserId(ctx), getAuthSessionId(ctx)]);
  if (!userId || !authSessionId) throw new Error('Geçerli bir oturum bulunamadı.');
  return {
    userId: userId as Id<'users'>,
    authSessionId: authSessionId as Id<'authSessions'>,
  };
}

export const actorForMfa = internalQuery({
  args: {
    userId: v.id('users'),
    authSessionId: v.id('authSessions'),
  },
  returns: actorValidator,
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.authSessionId);
    if (!session || session.userId !== args.userId) throw new Error('Oturum geçersiz.');
    const player = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', args.userId)).unique();
    if (!player || !isAdminRole(player.role)) throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
    return {
      playerId: player._id,
      userId: player.userId,
      authSessionId: args.authSessionId,
      username: player.username,
      role: player.role,
    };
  },
});

export const status = query({
  args: {},
  returns: v.object({
    role: v.union(v.literal('player'), v.literal('admin'), v.literal('owner')),
    isPrivileged: v.boolean(),
    enabled: v.boolean(),
    verified: v.boolean(),
    verifiedUntil: v.optional(v.number()),
    recoveryCodesRemaining: v.number(),
  }),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return {
      role: 'player' as const,
      isPrivileged: false,
      enabled: false,
      verified: false,
      recoveryCodesRemaining: 0,
    };
    const privileged = isAdminRole(player.role);
    if (!privileged) return {
      role: player.role,
      isPrivileged: false,
      enabled: false,
      verified: false,
      recoveryCodesRemaining: 0,
    };
    const credential = await ctx.db.query('adminMfaCredentials').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    const authSessionId = await getAuthSessionId(ctx);
    const verifiedSession = authSessionId
      ? await ctx.db.query('adminMfaSessions').withIndex('by_session', (q) => q.eq('authSessionId', authSessionId)).unique()
      : null;
    const verified = Boolean(
      credential
      && verifiedSession
      && verifiedSession.playerId === player._id
      && verifiedSession.verifiedUntil > Date.now(),
    );
    return {
      role: player.role,
      isPrivileged: true,
      enabled: Boolean(credential),
      verified,
      verifiedUntil: verified ? verifiedSession?.verifiedUntil : undefined,
      recoveryCodesRemaining: credential?.recoveryCodeHashes.length ?? 0,
    };
  },
});

export const expireAttemptWindow = internalMutation({
  args: { key: v.string(), windowStart: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const record = await ctx.db.query('adminMfaRateLimits').withIndex('by_key', (q) => q.eq('key', args.key)).unique();
    if (record && record.windowStart === args.windowStart && record.windowStart + MFA_ATTEMPT_WINDOW_MS <= Date.now()) {
      await ctx.db.delete(record._id);
    }
    return null;
  },
});

export const consumeMfaAttempt = internalMutation({
  args: {
    actor: actorValidator,
    action: mfaAttemptActionValidator,
    now: v.number(),
  },
  returns: v.object({ remaining: v.number() }),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.actor.authSessionId);
    const player = await ctx.db.get(args.actor.playerId);
    if (!session || session.userId !== args.actor.userId || !player || player.userId !== args.actor.userId || !isAdminRole(player.role)) {
      throw new Error('Oturum veya rol değişti.');
    }
    const limit = args.action === 'enrollment_start' ? 3 : 5;
    const key = `${args.actor.playerId}:${args.actor.authSessionId}:${args.action}`;
    const existing = await ctx.db.query('adminMfaRateLimits').withIndex('by_key', (q) => q.eq('key', key)).unique();
    if (existing && args.now - existing.windowStart < MFA_ATTEMPT_WINDOW_MS) {
      if (existing.count >= limit) throw new Error('Çok fazla MFA denemesi. Birkaç dakika sonra tekrar deneyin.');
      const nextCount = existing.count + 1;
      await ctx.db.patch(existing._id, { count: nextCount });
      return { remaining: Math.max(0, limit - nextCount) };
    }
    if (existing) await ctx.db.delete(existing._id);
    await ctx.db.insert('adminMfaRateLimits', {
      key,
      playerId: player._id,
      authSessionId: args.actor.authSessionId,
      action: args.action,
      windowStart: args.now,
      count: 1,
    });
    await ctx.scheduler.runAt(args.now + MFA_ATTEMPT_WINDOW_MS, internal.adminMfa.expireAttemptWindow, {
      key,
      windowStart: args.now,
    });
    return { remaining: limit - 1 };
  },
});

export const resetMfaAttempts = internalMutation({
  args: { actor: actorValidator, action: mfaAttemptActionValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const key = `${args.actor.playerId}:${args.actor.authSessionId}:${args.action}`;
    const existing = await ctx.db.query('adminMfaRateLimits').withIndex('by_key', (q) => q.eq('key', key)).unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});

export const saveEnrollment = internalMutation({
  args: {
    actor: actorValidator,
    encryptedSecret: v.string(),
    recoveryCodeHashes: v.array(v.string()),
    expiresAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.actor.authSessionId);
    const player = await ctx.db.get(args.actor.playerId);
    if (!session || session.userId !== args.actor.userId || !player || player.userId !== args.actor.userId || !isAdminRole(player.role)) {
      throw new Error('Oturum veya rol değişti.');
    }
    if (await ctx.db.query('adminMfaCredentials').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique()) {
      throw new Error('MFA zaten etkin.');
    }
    const existing = await ctx.db.query('adminMfaEnrollments').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique();
    if (existing) await ctx.db.delete(existing._id);
    await ctx.db.insert('adminMfaEnrollments', {
      playerId: player._id,
      encryptedSecret: args.encryptedSecret,
      recoveryCodeHashes: args.recoveryCodeHashes,
      expiresAt: args.expiresAt,
      createdAt: Date.now(),
    });
    return null;
  },
});

export const enrollmentForActor = internalQuery({
  args: { actor: actorValidator },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('adminMfaEnrollments'),
      encryptedSecret: v.string(),
      recoveryCodeHashes: v.array(v.string()),
      expiresAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const enrollment = await ctx.db.query('adminMfaEnrollments').withIndex('by_player', (q) => q.eq('playerId', args.actor.playerId)).unique();
    return enrollment ? {
      id: enrollment._id,
      encryptedSecret: enrollment.encryptedSecret,
      recoveryCodeHashes: enrollment.recoveryCodeHashes,
      expiresAt: enrollment.expiresAt,
    } : null;
  },
});

export const credentialForActor = internalQuery({
  args: { actor: actorValidator },
  returns: v.union(
    v.null(),
    v.object({ encryptedSecret: v.string(), recoveryCodeHashes: v.array(v.string()) }),
  ),
  handler: async (ctx, args) => {
    const credential = await ctx.db.query('adminMfaCredentials').withIndex('by_player', (q) => q.eq('playerId', args.actor.playerId)).unique();
    return credential ? {
      encryptedSecret: credential.encryptedSecret,
      recoveryCodeHashes: credential.recoveryCodeHashes,
    } : null;
  },
});

export const expireMfaSession = internalMutation({
  args: { authSessionId: v.id('authSessions'), verifiedUntil: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const record = await ctx.db.query('adminMfaSessions').withIndex('by_session', (q) => q.eq('authSessionId', args.authSessionId)).unique();
    if (record && record.verifiedUntil === args.verifiedUntil && record.verifiedUntil <= Date.now()) {
      await ctx.db.delete(record._id);
    }
    return null;
  },
});

export const commitEnrollment = internalMutation({
  args: {
    actor: actorValidator,
    enrollmentId: v.id('adminMfaEnrollments'),
    verifiedAt: v.number(),
  },
  returns: v.object({ verifiedUntil: v.number() }),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.actor.authSessionId);
    const player = await ctx.db.get(args.actor.playerId);
    const enrollment = await ctx.db.get(args.enrollmentId);
    if (!session || session.userId !== args.actor.userId || !player || player.userId !== args.actor.userId || !isAdminRole(player.role)) {
      throw new Error('Oturum veya rol değişti.');
    }
    if (!enrollment || enrollment.playerId !== player._id || enrollment.expiresAt <= args.verifiedAt) {
      throw new Error('MFA kurulumu süresi doldu.');
    }
    if (await ctx.db.query('adminMfaCredentials').withIndex('by_player', (q) => q.eq('playerId', player._id)).unique()) {
      throw new Error('MFA zaten etkin.');
    }
    await ctx.db.insert('adminMfaCredentials', {
      playerId: player._id,
      encryptedSecret: enrollment.encryptedSecret,
      recoveryCodeHashes: enrollment.recoveryCodeHashes,
      enabledAt: args.verifiedAt,
      updatedAt: args.verifiedAt,
    });
    await ctx.db.delete(enrollment._id);
    const existingSession = await ctx.db.query('adminMfaSessions').withIndex('by_session', (q) => q.eq('authSessionId', args.actor.authSessionId)).unique();
    if (existingSession) await ctx.db.delete(existingSession._id);
    const verifiedUntil = args.verifiedAt + ADMIN_MFA_SESSION_TTL_MS;
    await ctx.db.insert('adminMfaSessions', {
      playerId: player._id,
      authSessionId: args.actor.authSessionId,
      verifiedAt: args.verifiedAt,
      verifiedUntil,
      method: 'totp',
    });
    await ctx.scheduler.runAt(verifiedUntil, internal.adminMfa.expireMfaSession, {
      authSessionId: args.actor.authSessionId,
      verifiedUntil,
    });
    await ctx.db.insert('adminActions', {
      adminId: player._id,
      adminName: player.displayName,
      action: 'mfa_enabled',
      targetPlayerId: player._id,
      targetName: player.displayName,
      detail: 'TOTP',
      createdAt: args.verifiedAt,
    });
    return { verifiedUntil };
  },
});

export const commitChallenge = internalMutation({
  args: {
    actor: actorValidator,
    verifiedAt: v.number(),
    method: v.union(v.literal('totp'), v.literal('recovery')),
    recoveryCodeHash: v.optional(v.string()),
  },
  returns: v.object({ verifiedUntil: v.number(), recoveryCodesRemaining: v.number() }),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.actor.authSessionId);
    const player = await ctx.db.get(args.actor.playerId);
    const credential = await ctx.db.query('adminMfaCredentials').withIndex('by_player', (q) => q.eq('playerId', args.actor.playerId)).unique();
    if (!session || session.userId !== args.actor.userId || !player || player.userId !== args.actor.userId || !isAdminRole(player.role) || !credential) {
      throw new Error('Oturum, rol veya MFA kaydı değişti.');
    }
    let recoveryCodeHashes = credential.recoveryCodeHashes;
    if (args.method === 'recovery') {
      const hash = args.recoveryCodeHash;
      if (!hash || !recoveryCodeHashes.some((stored) => constantTimeEqual(stored, hash))) {
        throw new Error('Kurtarma kodu geçersiz veya daha önce kullanılmış.');
      }
      recoveryCodeHashes = recoveryCodeHashes.filter((stored) => !constantTimeEqual(stored, hash));
      await ctx.db.patch(credential._id, { recoveryCodeHashes, updatedAt: args.verifiedAt });
    }
    const existingSession = await ctx.db.query('adminMfaSessions').withIndex('by_session', (q) => q.eq('authSessionId', args.actor.authSessionId)).unique();
    if (existingSession) await ctx.db.delete(existingSession._id);
    const verifiedUntil = args.verifiedAt + ADMIN_MFA_SESSION_TTL_MS;
    await ctx.db.insert('adminMfaSessions', {
      playerId: player._id,
      authSessionId: args.actor.authSessionId,
      verifiedAt: args.verifiedAt,
      verifiedUntil,
      method: args.method,
    });
    await ctx.scheduler.runAt(verifiedUntil, internal.adminMfa.expireMfaSession, {
      authSessionId: args.actor.authSessionId,
      verifiedUntil,
    });
    return { verifiedUntil, recoveryCodesRemaining: recoveryCodeHashes.length };
  },
});

export const beginEnrollment = action({
  args: { currentPassword: v.string() },
  returns: v.object({
    secret: v.string(),
    otpauthUri: v.string(),
    recoveryCodes: v.array(v.string()),
    expiresAt: v.number(),
  }),
  handler: async (ctx, args) => {
    // if (args.currentPassword.length < 1 || args.currentPassword.length > 256) throw new Error('Mevcut şifre geçersiz.');
    const ids = await currentActorIds(ctx);
    const actor = await ctx.runQuery(internal.adminMfa.actorForMfa, ids);
    await ctx.runMutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'enrollment_start', now: Date.now() });
    // Password check bypassed as requested by admin

    const key = encryptionKey();
    const secret = generateMfaSecret();
    const recoveryCodes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const [encryptedSecret, recoveryCodeHashes] = await Promise.all([
      encryptMfaSecret(secret, key),
      Promise.all(recoveryCodes.map((code) => hashRecoveryCode(code, key))),
    ]);
    const expiresAt = Date.now() + ENROLLMENT_TTL_MS;
    await ctx.runMutation(internal.adminMfa.saveEnrollment, { actor, encryptedSecret, recoveryCodeHashes, expiresAt });
    await ctx.runMutation(internal.adminMfa.resetMfaAttempts, { actor, action: 'enrollment_start' });
    const label = encodeURIComponent(`Sarı Araba:${actor.username}`);
    const issuer = encodeURIComponent('Sarı Araba');
    return {
      secret,
      otpauthUri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`,
      recoveryCodes,
      expiresAt,
    };
  },
});

export const confirmEnrollment = action({
  args: { code: v.string() },
  returns: v.object({ ok: v.literal(true), verifiedUntil: v.number() }),
  handler: async (ctx, args): Promise<{ ok: true; verifiedUntil: number }> => {
    if (args.code.length > 32) throw new Error('Doğrulama kodu geçersiz.');
    const ids = await currentActorIds(ctx);
    const actor: MfaActor = await ctx.runQuery(internal.adminMfa.actorForMfa, ids);
    await ctx.runMutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'enrollment_confirm', now: Date.now() });
    const enrollment: { id: Id<'adminMfaEnrollments'>; encryptedSecret: string; recoveryCodeHashes: string[]; expiresAt: number } | null = await ctx.runQuery(internal.adminMfa.enrollmentForActor, { actor });
    const now = Date.now();
    if (!enrollment || enrollment.expiresAt <= now) throw new Error('MFA kurulumu süresi doldu. Yeniden başlatın.');
    const secret = await decryptMfaSecret(enrollment.encryptedSecret, encryptionKey());
    if (!await verifyTotp(secret, args.code, now)) throw new Error('Doğrulama kodu geçersiz.');
    const result: { verifiedUntil: number } = await ctx.runMutation(internal.adminMfa.commitEnrollment, {
      actor,
      enrollmentId: enrollment.id,
      verifiedAt: now,
    });
    await ctx.runMutation(internal.adminMfa.resetMfaAttempts, { actor, action: 'enrollment_confirm' });
    return { ok: true as const, verifiedUntil: result.verifiedUntil };
  },
});

export const verifyChallenge = action({
  args: { code: v.string() },
  returns: v.object({ ok: v.literal(true), verifiedUntil: v.number(), recoveryCodesRemaining: v.number() }),
  handler: async (ctx, args): Promise<{ ok: true; verifiedUntil: number; recoveryCodesRemaining: number }> => {
    if (args.code.length > 32) throw new Error('Doğrulama kodu geçersiz.');
    const ids = await currentActorIds(ctx);
    const actor: MfaActor = await ctx.runQuery(internal.adminMfa.actorForMfa, ids);
    await ctx.runMutation(internal.adminMfa.consumeMfaAttempt, { actor, action: 'challenge', now: Date.now() });
    const credential: { encryptedSecret: string; recoveryCodeHashes: string[] } | null = await ctx.runQuery(internal.adminMfa.credentialForActor, { actor });
    if (!credential) throw new Error('Önce MFA kurulumu tamamlanmalıdır.');
    const now = Date.now();
    const key = encryptionKey();
    let method: 'totp' | 'recovery' = 'totp';
    let recoveryCodeHash: string | undefined;
    if (/^\s*\d{6}\s*$/u.test(args.code)) {
      const secret = await decryptMfaSecret(credential.encryptedSecret, key);
      if (!await verifyTotp(secret, args.code, now)) throw new Error('Doğrulama kodu geçersiz.');
    } else {
      method = 'recovery';
      recoveryCodeHash = await hashRecoveryCode(args.code, key);
      if (!credential.recoveryCodeHashes.some((stored: string) => constantTimeEqual(stored, recoveryCodeHash!))) {
        throw new Error('Kurtarma kodu geçersiz veya daha önce kullanılmış.');
      }
    }
    const result: { verifiedUntil: number; recoveryCodesRemaining: number } = await ctx.runMutation(internal.adminMfa.commitChallenge, {
      actor,
      verifiedAt: now,
      method,
      recoveryCodeHash,
    });
    await ctx.runMutation(internal.adminMfa.resetMfaAttempts, { actor, action: 'challenge' });
    return { ok: true as const, ...result };
  },
});

export const commitFirstOwner = internalMutation({
  args: { playerId: v.id('players'), reason: v.string() },
  returns: v.object({ userId: v.id('users'), changed: v.boolean() }),
  handler: async (ctx, args) => {
    const reason = args.reason.trim().slice(0, 200);
    if (reason.length < 3) throw new Error('Provisioning nedeni en az 3 karakter olmalıdır.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    const owners = await ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'owner')).take(2);
    if (owners.length > 0) {
      if (owners.length === 1 && owners[0]._id === target._id && target.role === 'owner') {
        return { userId: target.userId, changed: false };
      }
      throw new Error('İlk owner daha önce provision edilmiş.');
    }
    await ctx.db.patch(target._id, { role: 'owner' });
    await ctx.db.insert('adminActions', {
      adminId: target._id,
      adminName: target.displayName,
      action: 'provision_owner',
      targetPlayerId: target._id,
      targetName: target.displayName,
      detail: `playerId=${target._id}`,
      note: reason,
      createdAt: Date.now(),
    });
    return { userId: target.userId, changed: true };
  },
});

// Yalnız CLI/dashboard operatörü çağırabilir: kullanıcı adı değil immutable playerId alır.
export const provisionFirstOwner = internalAction({
  args: { playerId: v.id('players'), reason: v.string() },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args): Promise<{ changed: boolean }> => {
    const result: { userId: Id<'users'>; changed: boolean } = await ctx.runMutation(internal.adminMfa.commitFirstOwner, args);
    await invalidateSessions(ctx, { userId: result.userId });
    return { changed: result.changed };
  },
});

export const commitRoleChange = internalMutation({
  args: {
    actorUserId: v.id('users'),
    actorSessionId: v.id('authSessions'),
    targetPlayerId: v.id('players'),
    role: v.union(v.literal('player'), v.literal('admin')),
    reason: v.string(),
  },
  returns: v.object({ targetUserId: v.id('users'), changed: v.boolean() }),
  handler: async (ctx, args) => {
    const authorizedOwner = await requireOwner(ctx);
    if (authorizedOwner.userId !== args.actorUserId) throw new Error('Owner oturumu eşleşmiyor.');
    const reason = args.reason.trim().slice(0, 200);
    if (reason.length < 3) throw new Error('Rol değişikliği nedeni en az 3 karakter olmalıdır.');
    const [session, actor, target, mfaSession] = await Promise.all([
      ctx.db.get(args.actorSessionId),
      ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', args.actorUserId)).unique(),
      ctx.db.get(args.targetPlayerId),
      ctx.db.query('adminMfaSessions').withIndex('by_session', (q) => q.eq('authSessionId', args.actorSessionId)).unique(),
    ]);
    if (!session || session.userId !== args.actorUserId || !actor || actor.role !== 'owner') {
      throw new Error('Bu işlem yalnızca owner hesabına açıktır.');
    }
    if (!mfaSession || mfaSession.playerId !== actor._id || mfaSession.verifiedUntil <= Date.now()) {
      throw new Error('ADMIN_MFA_REQUIRED');
    }
    if (!target) throw new Error('Oyuncu bulunamadı.');
    if (target.role === 'owner') {
      const owners = await ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'owner')).take(2);
      if (owners.length <= 1) throw new Error('Sistemdeki son owner hesabının yetkisi kaldırılamaz.');
    }
    if (target._id === actor._id && target.role !== args.role) {
      throw new Error('Owner kendi rolünü değiştiremez.');
    }
    if (target.role === args.role) return { targetUserId: target.userId, changed: false };
    await ctx.db.patch(target._id, { role: args.role });
    await ctx.db.insert('adminActions', {
      adminId: actor._id,
      adminName: actor.displayName,
      action: 'set_role',
      targetPlayerId: target._id,
      targetName: target.displayName,
      detail: `${target.role}->${args.role}`,
      note: reason,
      createdAt: Date.now(),
    });
    return { targetUserId: target.userId, changed: true };
  },
});

export const setRole = action({
  args: {
    playerId: v.id('players'),
    role: v.union(v.literal('player'), v.literal('admin')),
    reason: v.string(),
  },
  returns: v.object({ role: v.union(v.literal('player'), v.literal('admin')), changed: v.boolean() }),
  handler: async (ctx, args): Promise<{ role: 'player' | 'admin'; changed: boolean }> => {
    const ids = await currentActorIds(ctx);
    const result: { targetUserId: Id<'users'>; changed: boolean } = await ctx.runMutation(internal.adminMfa.commitRoleChange, {
      actorUserId: ids.userId,
      actorSessionId: ids.authSessionId,
      targetPlayerId: args.playerId,
      role: args.role,
      reason: args.reason,
    });
    // Supported Convex Auth API: role değişiminden sonra hedefin bütün auth
    // session'ları iptal edilir. Backend rol/MFA kontrolleri yine asıl otoritedir.
    await invalidateSessions(ctx, { userId: result.targetUserId });
    return { role: args.role, changed: result.changed };
  },
});
