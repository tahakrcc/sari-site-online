import { internalMutation } from './functions';
import { v } from 'convex/values';

import { invalidateSessions } from '@convex-dev/auth/server';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { internalAction, internalQuery } from './_generated/server';

const PORTAL_AUTH_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CLEANUP_BATCH = 100;

export const create = internalMutation({
  args: { userId: v.id('users') },
  returns: v.id('authSessions'),
  handler: async (ctx, args) => {
    const now = Date.now();
    const expiresAt = now + PORTAL_AUTH_SESSION_TTL_MS;
    const authSessionId = await ctx.db.insert('authSessions', {
      userId: args.userId,
      expirationTime: expiresAt,
    });
    const markerId = await ctx.db.insert('adminPortalAuthSessions', {
      userId: args.userId,
      authSessionId,
      expiresAt,
      createdAt: now,
      active: true,
    });
    await ctx.scheduler.runAt(expiresAt, internal.adminPortalSessions.expire, {
      markerId,
      expectedExpiresAt: expiresAt,
    });
    return authSessionId;
  },
});

export const expire = internalMutation({
  args: {
    markerId: v.id('adminPortalAuthSessions'),
    expectedExpiresAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const marker = await ctx.db.get(args.markerId);
    if (!marker || marker.expiresAt !== args.expectedExpiresAt || marker.active === false) return null;
    const now = Date.now();
    if (now < marker.expiresAt) {
      await ctx.scheduler.runAt(marker.expiresAt, internal.adminPortalSessions.expire, args);
      return null;
    }
    await ctx.db.patch(marker._id, { active: false, expiredAt: now });
    return null;
  },
});

export const isPortalSession = internalQuery({
  args: { authSessionId: v.id('authSessions'), userId: v.id('users') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const marker = await ctx.db
      .query('adminPortalAuthSessions')
      .withIndex('by_session', (q) => q.eq('authSessionId', args.authSessionId))
      .unique();
    // Saat tabanlı değerler reactive sorguyu kendiliğinden yeniden çalıştırmaz.
    // Süre sonunu yukarıdaki scheduler kalıcı bir durum değişikliğine çevirir.
    return Boolean(marker && marker.userId === args.userId && marker.active !== false);
  },
});

export const cleanupExpired = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number(), continued: v.boolean() }),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query('adminPortalAuthSessions')
      .withIndex('by_expiresAt', (q) => q.lte('expiresAt', Date.now()))
      .take(CLEANUP_BATCH);
    for (const marker of expired) await ctx.db.delete(marker._id);
    const continued = expired.length === CLEANUP_BATCH;
    if (continued) await ctx.scheduler.runAfter(0, internal.adminPortalSessions.cleanupExpired, {});
    return { deleted: expired.length, continued };
  },
});

export const privilegedUserIds = internalQuery({
  args: {},
  returns: v.array(v.id('users')),
  handler: async (ctx) => {
    const [admins, owners] = await Promise.all([
      ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'admin')).collect(),
      ctx.db.query('players').withIndex('by_role', (q) => q.eq('role', 'owner')).collect(),
    ]);
    return [...new Set([...admins, ...owners].map((player) => player.userId))];
  },
});

// Bu geçiş işlevi, işaret tablosu eklenmeden önce açılmış yönetici oturumlarını
// tek seferde kapatır. Böylece eski web oturumları mobil oturum gibi görünemez.
export const invalidateLegacyPrivilegedSessions = internalAction({
  args: {},
  returns: v.object({ invalidatedUsers: v.number() }),
  handler: async (ctx): Promise<{ invalidatedUsers: number }> => {
    const userIds: Id<'users'>[] = await ctx.runQuery(internal.adminPortalSessions.privilegedUserIds, {});
    for (const userId of userIds) await invalidateSessions(ctx, { userId });
    return { invalidatedUsers: userIds.length };
  },
});
