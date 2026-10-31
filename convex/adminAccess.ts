import { internalMutation } from './functions';
import { getAuthSessionId, getAuthUserId, invalidateSessions } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { action, env, internalAction, internalQuery, query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { requireAdmin, requireOwner } from './lib/admin';
import { isAdminRole } from '../shared/roles';
import { syncDirectoryMembership } from './lib/metrics';

const CODE_TTL_MS = 2 * 60 * 1000;
export const ADMIN_WEB_SESSION_TTL_MS = 30 * 60 * 1000;
const LOCK_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const CODE_SPACE = 100_000_000;
const MAX_UNBIASED_UINT32 = Math.floor(0x1_0000_0000 / CODE_SPACE) * CODE_SPACE;
const LOGIN_CONTEXT_TTL_MS = 2 * 60 * 1000;
const ACCESS_CLEANUP_BATCH = 100;
const ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1000;

const actorValidator = v.object({
  playerId: v.id('players'),
  userId: v.id('users'),
  authSessionId: v.id('authSessions'),
  role: v.union(v.literal('admin'), v.literal('owner')),
});

type Actor = {
  playerId: Id<'players'>;
  userId: Id<'users'>;
  authSessionId: Id<'authSessions'>;
  role: 'admin' | 'owner';
};

function accessSecret() {
  const secret = env.ADMIN_ACCESS_CODE_SECRET;
  if (!secret || secret.length < 32) throw new Error('Yönetici giriş anahtarı yapılandırılmadı.');
  return secret;
}

async function hashCode(playerId: string, code: string) {
  const bytes = new TextEncoder().encode(`${accessSecret()}:${playerId}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function currentActorIds(ctx: Parameters<typeof getAuthUserId>[0]) {
  const [userId, authSessionId] = await Promise.all([getAuthUserId(ctx), getAuthSessionId(ctx)]);
  if (!userId || !authSessionId) throw new Error('Geçerli bir oturum bulunamadı.');
  return { userId: userId as Id<'users'>, authSessionId: authSessionId as Id<'authSessions'> };
}

export const actorForAccess = internalQuery({
  args: { userId: v.id('users'), authSessionId: v.id('authSessions') },
  returns: actorValidator,
  handler: async (ctx, args) => {
    const [session, player] = await Promise.all([
      ctx.db.get(args.authSessionId),
      ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', args.userId)).unique(),
    ]);
    if (!session || session.userId !== args.userId || session.expirationTime <= Date.now()) {
      throw new Error('Oturum geçersiz.');
    }
    if (!player || !isAdminRole(player.role)) throw new Error('Bu işlem yalnızca yönetici hesaplarına açıktır.');
    return { playerId: player._id, userId: player.userId, authSessionId: args.authSessionId, role: player.role };
  },
});

export const status = query({
  args: {},
  returns: v.object({
    role: v.union(v.literal('player'), v.literal('admin'), v.literal('owner')),
    isPrivileged: v.boolean(),
    verified: v.boolean(),
    verifiedUntil: v.optional(v.number()),
  }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player || !isAdminRole(player.role)) return { role: player?.role ?? 'player', isPrivileged: false, verified: false };
    const authSessionId = await getAuthSessionId(ctx);
    const access = authSessionId
      ? await ctx.db.query('adminWebSessions').withIndex('by_session', (q) => q.eq('authSessionId', authSessionId)).unique()
      : null;
    // Yeni oturumlarda süre dolumu scheduler ile `active: false` olarak
    // materialize edilir; bu alan değişince reactive istemciler anında güncellenir.
    const verified = Boolean(access && access.playerId === player._id && access.active !== false);
    return { role: player.role, isPrivileged: true, verified, verifiedUntil: verified ? access!.verifiedUntil : undefined };
  },
});

export const replaceCode = internalMutation({
  args: { actor: actorValidator, codeHash: v.string(), now: v.number(), expiresAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.actor.playerId);
    if (!player || player.userId !== args.actor.userId || !isAdminRole(player.role)) throw new Error('Yönetici rolü değişti.');
    const existing = await ctx.db.query('adminAccessCodes').withIndex('by_player', (q) => q.eq('playerId', player._id)).collect();
    for (const row of existing) await ctx.db.delete(row._id);
    await ctx.db.insert('adminAccessCodes', { playerId: player._id, codeHash: args.codeHash, createdAt: args.now, expiresAt: args.expiresAt });
    return null;
  },
});

export const generateCode = action({
  args: {},
  returns: v.object({ code: v.string(), expiresAt: v.number() }),
  handler: async (ctx) => {
    const ids = await currentActorIds(ctx);
    const actor: Actor = await ctx.runQuery(internal.adminAccess.actorForAccess, ids);
    const portalSession: boolean = await ctx.runQuery(internal.adminPortalSessions.isPortalSession, {
      authSessionId: actor.authSessionId,
      userId: actor.userId,
    });
    if (portalSession) throw new Error('Yönetici giriş kodu yalnızca mobil uygulamadan oluşturulabilir.');
    const values = new Uint32Array(1);
    do crypto.getRandomValues(values);
    while (values[0] >= MAX_UNBIASED_UINT32);
    const code = String(values[0] % CODE_SPACE).padStart(8, '0');
    const now = Date.now();
    const expiresAt = now + CODE_TTL_MS;
    await ctx.runMutation(internal.adminAccess.replaceCode, { actor, codeHash: await hashCode(actor.playerId, code), now, expiresAt });
    return { code, expiresAt };
  },
});

export const redeemCodeCommit = internalMutation({
  args: { actor: actorValidator, codeHash: v.string(), now: v.number() },
  returns: v.object({ ok: v.boolean(), attemptsRemaining: v.number(), lockedUntil: v.optional(v.number()), verifiedUntil: v.optional(v.number()) }),
  handler: async (ctx, args) => {
    // Kilit oyuncu hesabına bağlıdır; yeni bir web oturumu açmak sayacı sıfırlamaz.
    const key = String(args.actor.playerId);
    const attempt = await ctx.db.query('adminAccessAttempts').withIndex('by_key', (q) => q.eq('key', key)).unique();
    if (attempt?.lockedUntil && attempt.lockedUntil > args.now) return { ok: false, attemptsRemaining: 0, lockedUntil: attempt.lockedUntil };

    const code = await ctx.db.query('adminAccessCodes').withIndex('by_hash', (q) => q.eq('codeHash', args.codeHash)).unique();
    const valid = Boolean(code && code.playerId === args.actor.playerId && !code.usedAt && code.expiresAt > args.now);
    if (!valid) {
      const count = (attempt?.lockedUntil && attempt.lockedUntil <= args.now ? 0 : attempt?.count ?? 0) + 1;
      const lockedUntil = count >= MAX_ATTEMPTS ? args.now + LOCK_MS : undefined;
      if (attempt) await ctx.db.patch(attempt._id, { count: lockedUntil ? 0 : count, lockedUntil, updatedAt: args.now });
      else await ctx.db.insert('adminAccessAttempts', { key, playerId: args.actor.playerId, authSessionId: args.actor.authSessionId, count: lockedUntil ? 0 : count, lockedUntil, updatedAt: args.now });
      return { ok: false, attemptsRemaining: lockedUntil ? 0 : MAX_ATTEMPTS - count, lockedUntil };
    }

    await ctx.db.patch(code!._id, { usedAt: args.now });
    if (attempt) await ctx.db.delete(attempt._id);
    const prior = await ctx.db.query('adminWebSessions').withIndex('by_session', (q) => q.eq('authSessionId', args.actor.authSessionId)).unique();
    if (prior) await ctx.db.delete(prior._id);
    const verifiedUntil = args.now + ADMIN_WEB_SESSION_TTL_MS;
    const webSessionId = await ctx.db.insert('adminWebSessions', {
      playerId: args.actor.playerId,
      authSessionId: args.actor.authSessionId,
      verifiedAt: args.now,
      verifiedUntil,
      active: true,
    });
    await ctx.scheduler.runAt(verifiedUntil, internal.adminAccess.expireWebSession, {
      webSessionId,
      expectedVerifiedUntil: verifiedUntil,
    });
    return { ok: true, attemptsRemaining: MAX_ATTEMPTS, verifiedUntil };
  },
});

export const expireWebSession = internalMutation({
  args: {
    webSessionId: v.id('adminWebSessions'),
    expectedVerifiedUntil: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.webSessionId);
    if (!session || session.verifiedUntil !== args.expectedVerifiedUntil || session.active === false) return null;
    const now = Date.now();
    if (now < session.verifiedUntil) {
      await ctx.scheduler.runAt(session.verifiedUntil, internal.adminAccess.expireWebSession, args);
      return null;
    }
    await ctx.db.patch(session._id, { active: false, expiredAt: now });
    return null;
  },
});

export const redeemCode = action({
  args: { code: v.string() },
  returns: v.object({ ok: v.boolean(), attemptsRemaining: v.number(), lockedUntil: v.optional(v.number()), verifiedUntil: v.optional(v.number()) }),
  handler: async (ctx, args): Promise<{ ok: boolean; attemptsRemaining: number; lockedUntil?: number; verifiedUntil?: number }> => {
    const ids = await currentActorIds(ctx);
    const actor: Actor = await ctx.runQuery(internal.adminAccess.actorForAccess, ids);
    const portalSession: boolean = await ctx.runQuery(internal.adminPortalSessions.isPortalSession, {
      authSessionId: actor.authSessionId,
      userId: actor.userId,
    });
    if (!portalSession) throw new Error('Yönetici kodu yalnızca web yönetim panelinde doğrulanabilir.');
    const code = args.code.replace(/\D/gu, '').slice(0, 8);
    if (code.length !== 8) return { ok: false, attemptsRemaining: MAX_ATTEMPTS };
    return ctx.runMutation(internal.adminAccess.redeemCodeCommit, { actor, codeHash: await hashCode(actor.playerId, code), now: Date.now() });
  },
});

const optionalShortText = v.optional(v.string());

export const beginLoginContext = internalMutation({
  args: { actor: actorValidator, challenge: v.string(), now: v.number() },
  returns: v.object({ challenge: v.string(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.actor.authSessionId);
    if (!session || session.userId !== args.actor.userId) throw new Error('Oturum geçersiz.');
    const prior = await ctx.db
      .query('adminLoginContextChallenges')
      .withIndex('by_session', (q) => q.eq('authSessionId', args.actor.authSessionId))
      .collect();
    for (const row of prior) await ctx.db.delete(row._id);
    const expiresAt = args.now + LOGIN_CONTEXT_TTL_MS;
    await ctx.db.insert('adminLoginContextChallenges', {
      playerId: args.actor.playerId,
      authSessionId: args.actor.authSessionId,
      challenge: args.challenge,
      expiresAt,
      createdAt: args.now,
    });
    return { challenge: args.challenge, expiresAt };
  },
});

export const createLoginContextChallenge = action({
  args: {},
  returns: v.object({ challenge: v.string(), expiresAt: v.number() }),
  handler: async (ctx): Promise<{ challenge: string; expiresAt: number }> => {
    const ids = await currentActorIds(ctx);
    const actor: Actor = await ctx.runQuery(internal.adminAccess.actorForAccess, ids);
    return ctx.runMutation(internal.adminAccess.beginLoginContext, {
      actor,
      challenge: crypto.randomUUID(),
      now: Date.now(),
    });
  },
});

type LoginContext = {
  challenge: string;
  issuedAt: number;
  ip: string;
  city?: string;
  region?: string;
  country?: string;
  userAgent?: string;
};

function loginContextPayload(value: LoginContext) {
  return JSON.stringify([
    value.challenge,
    value.issuedAt,
    value.ip,
    value.city ?? '',
    value.region ?? '',
    value.country ?? '',
    value.userAgent ?? '',
  ]);
}

async function expectedLoginContextSignature(value: LoginContext) {
  const secret = env.ADMIN_LOGIN_CONTEXT_SECRET;
  if (!secret || secret.length < 32) throw new Error('Yönetici giriş kaydı imza anahtarı yapılandırılmadı.');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(loginContextPayload(value)));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function timingSafeHexEqual(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/u.test(left) || !/^[a-f0-9]{64}$/u.test(right)) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

export const recordLoginContext = internalMutation({
  args: {
    playerId: v.id('players'), authSessionId: v.id('authSessions'), challenge: v.string(), ip: v.string(),
    city: optionalShortText, region: optionalShortText, country: optionalShortText,
    userAgent: optionalShortText, now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const challenge = await ctx.db
      .query('adminLoginContextChallenges')
      .withIndex('by_challenge', (q) => q.eq('challenge', args.challenge))
      .unique();
    if (!challenge || challenge.playerId !== args.playerId || challenge.authSessionId !== args.authSessionId
      || challenge.usedAt || challenge.expiresAt <= args.now) throw new Error('Giriş kaydı doğrulanamadı.');
    const prior = await ctx.db.query('adminLoginEvents').withIndex('by_session', (q) => q.eq('authSessionId', args.authSessionId)).unique();
    if (prior) return null;
    await ctx.db.patch(challenge._id, { usedAt: args.now });
    await ctx.db.insert('adminLoginEvents', {
      playerId: args.playerId,
      authSessionId: args.authSessionId,
      ip: args.ip.trim().slice(0, 80) || 'Bilinmiyor',
      city: args.city?.trim().slice(0, 80) || undefined,
      region: args.region?.trim().slice(0, 80) || undefined,
      country: args.country?.trim().slice(0, 80) || undefined,
      userAgent: args.userAgent?.trim().slice(0, 300) || undefined,
      createdAt: args.now,
    });
    return null;
  },
});

export const saveLoginContext = action({
  args: {
    challenge: v.string(), issuedAt: v.number(), signature: v.string(), ip: v.string(),
    city: optionalShortText, region: optionalShortText, country: optionalShortText, userAgent: optionalShortText,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const ids = await currentActorIds(ctx);
    const actor: Actor = await ctx.runQuery(internal.adminAccess.actorForAccess, ids);
    const now = Date.now();
    if (!Number.isSafeInteger(args.issuedAt) || Math.abs(now - args.issuedAt) > LOGIN_CONTEXT_TTL_MS) {
      throw new Error('Giriş kaydının süresi doldu.');
    }
    const context: LoginContext = {
      challenge: args.challenge,
      issuedAt: args.issuedAt,
      ip: args.ip,
      city: args.city,
      region: args.region,
      country: args.country,
      userAgent: args.userAgent,
    };
    const expected = await expectedLoginContextSignature(context);
    if (!timingSafeHexEqual(args.signature.toLowerCase(), expected)) throw new Error('Giriş kaydı imzası geçersiz.');
    await ctx.runMutation(internal.adminAccess.recordLoginContext, {
      playerId: actor.playerId,
      authSessionId: actor.authSessionId,
      challenge: args.challenge,
      ip: args.ip,
      city: args.city,
      region: args.region,
      country: args.country,
      userAgent: args.userAgent,
      now,
    });
    return null;
  },
});

const loginEventValidator = v.object({
    id: v.id('adminLoginEvents'), adminName: v.string(), ip: v.string(), city: optionalShortText,
    region: optionalShortText, country: optionalShortText, userAgent: optionalShortText, createdAt: v.number(),
});

export const loginEventsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(loginEventValidator),
  handler: async (ctx, args) => {
    try { await requireAdmin(ctx); } catch { return { page: [], isDone: true, continueCursor: '' }; }
    const result = await ctx.db.query('adminLoginEvents').withIndex('by_created').order('desc').paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map(async (row) => ({
      id: row._id,
      adminName: (await ctx.db.get(row.playerId))?.displayName ?? 'Yönetici',
      ip: row.ip, city: row.city, region: row.region, country: row.country,
      userAgent: row.userAgent, createdAt: row.createdAt,
    }))) };
  },
});

export const cleanupExpiredAccessState = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number(), continued: v.boolean() }),
  handler: async (ctx) => {
    const now = Date.now();
    const [codes, webSessions, challenges, attempts] = await Promise.all([
      ctx.db.query('adminAccessCodes').withIndex('by_expiresAt', (q) => q.lte('expiresAt', now)).take(ACCESS_CLEANUP_BATCH),
      ctx.db.query('adminWebSessions').withIndex('by_verifiedUntil', (q) => q.lte('verifiedUntil', now)).take(ACCESS_CLEANUP_BATCH),
      ctx.db.query('adminLoginContextChallenges').withIndex('by_expiresAt', (q) => q.lte('expiresAt', now)).take(ACCESS_CLEANUP_BATCH),
      ctx.db.query('adminAccessAttempts').withIndex('by_updatedAt', (q) => q.lte('updatedAt', now - ATTEMPT_RETENTION_MS)).take(ACCESS_CLEANUP_BATCH),
    ]);
    const expired = [...codes, ...webSessions, ...challenges, ...attempts];
    for (const row of expired) await ctx.db.delete(row._id);
    return {
      deleted: expired.length,
      continued: [codes, webSessions, challenges, attempts].some((rows) => rows.length === ACCESS_CLEANUP_BATCH),
    };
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
      if (owners.length === 1 && owners[0]._id === target._id && target.role === 'owner') return { userId: target.userId, changed: false };
      throw new Error('İlk owner daha önce provision edilmiş.');
    }
    await ctx.db.patch(target._id, { role: 'owner' });
    await syncDirectoryMembership(ctx, target._id);
    await ctx.db.insert('adminActions', { adminId: target._id, adminName: target.displayName, action: 'provision_owner', targetPlayerId: target._id, targetName: target.displayName, detail: `playerId=${target._id}`, note: reason, createdAt: Date.now() });
    return { userId: target.userId, changed: true };
  },
});

export const provisionFirstOwner = internalAction({
  args: { playerId: v.id('players'), reason: v.string() },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args): Promise<{ changed: boolean }> => {
    const result: { userId: Id<'users'>; changed: boolean } = await ctx.runMutation(internal.adminAccess.commitFirstOwner, args);
    await invalidateSessions(ctx, { userId: result.userId });
    return { changed: result.changed };
  },
});

export const commitRoleChange = internalMutation({
  args: { actorUserId: v.id('users'), targetPlayerId: v.id('players'), role: v.union(v.literal('player'), v.literal('admin')), reason: v.string() },
  returns: v.object({ targetUserId: v.id('users'), changed: v.boolean() }),
  handler: async (ctx, args) => {
    const actor = await requireOwner(ctx);
    if (actor.userId !== args.actorUserId) throw new Error('Owner oturumu eşleşmiyor.');
    const reason = args.reason.trim().slice(0, 200);
    if (reason.length < 3) throw new Error('Rol değişikliği nedeni en az 3 karakter olmalıdır.');
    const target = await ctx.db.get(args.targetPlayerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    if (target._id === actor._id) throw new Error('Owner kendi rolünü değiştiremez.');
    if (target.role === args.role) return { targetUserId: target.userId, changed: false };
    await ctx.db.patch(target._id, { role: args.role, ...(args.role === 'player' && target.equippedBadgeId === 'system-admin' ? { equippedBadgeId: undefined } : {}) });
    await syncDirectoryMembership(ctx, target._id);
    await ctx.db.insert('adminActions', { adminId: actor._id, adminName: actor.displayName, action: 'set_role', targetPlayerId: target._id, targetName: target.displayName, detail: `${target.role}->${args.role}`, note: reason, createdAt: Date.now() });
    return { targetUserId: target.userId, changed: true };
  },
});

export const setRole = action({
  args: { playerId: v.id('players'), role: v.union(v.literal('player'), v.literal('admin')), reason: v.string() },
  returns: v.object({ role: v.union(v.literal('player'), v.literal('admin')), changed: v.boolean() }),
  handler: async (ctx, args): Promise<{ role: 'player' | 'admin'; changed: boolean }> => {
    const ids = await currentActorIds(ctx);
    const result: { targetUserId: Id<'users'>; changed: boolean } = await ctx.runMutation(internal.adminAccess.commitRoleChange, { actorUserId: ids.userId, targetPlayerId: args.playerId, role: args.role, reason: args.reason });
    await invalidateSessions(ctx, { userId: result.targetUserId });
    return { role: args.role, changed: result.changed };
  },
});
