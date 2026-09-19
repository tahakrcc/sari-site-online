/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';
import { operationalFingerprint, redactOperationalText } from './operationalEvents';

const modules = import.meta.glob('./**/*.*s');

async function identity(t: ReturnType<typeof convexTest>, role: 'player' | 'admin' = 'player', verified = false) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${role}-${crypto.randomUUID()}@example.com` }));
  const result = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert('players', {
      userId, role, displayName: role, username: `${role}-${crypto.randomUUID()}`, avatarInitials: 'OP', city: 'İstanbul', balance: 0,
      xp: 0, level: 1, levelTitle: 'Başlangıç', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'default', unlockedProfileFrames: ['default'], showcaseVehicleIds: [], createdAt: Date.now(),
    });
    const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 86_400_000 });
    if (role === 'admin') {
      if (verified) await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
    }
    return { playerId, sessionId };
  });
  return { client: t.withIdentity({ subject: `${userId}|${result.sessionId}` }), playerId: result.playerId };
}

const payload = (context = 'render-home') => ({ source: 'render' as const, severity: 'fatal' as const, context, message: 'boom' });

describe('operational events', () => {
  it('redacts sensitive values and fingerprints deterministically', () => {
    const input = 'Bearer abc.def token eyJabcdefgh.abcdefgh.abcdefgh user@example.com https://a.test/p?q=secret ExpoPushToken[abcdefgh1234]';
    const redacted = redactOperationalText(input);
    expect(redacted).not.toContain('abc.def');
    expect(redacted).not.toContain('user@example.com');
    expect(redacted).not.toContain('q=secret');
    expect(redacted).not.toContain('abcdefgh1234');
    expect(redactOperationalText('value', 'authorization')).toBe('[REDACTED]');
    expect(operationalFingerprint('a', 'b', 'c')).toBe(operationalFingerprint('a', 'b', 'c'));
  });

  it('denies anonymous reports, deduplicates, redacts at write, and rate limits players', async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.operationalEvents.report, payload())).rejects.toThrow();
    const { client } = await identity(t);
    const first = await client.mutation(api.operationalEvents.report, { ...payload(), message: 'user@example.com https://a.test/p?token=abc' });
    const duplicate = await client.mutation(api.operationalEvents.report, { ...payload(), message: 'user@example.com https://a.test/p?token=abc' });
    expect(first.status).toBe('stored');
    expect(duplicate).toEqual({ status: 'deduped', fingerprint: first.fingerprint });
    await t.run(async (ctx) => {
      const event = await ctx.db.query('operationalEvents').first();
      expect(event?.occurrences).toBe(2);
      expect(event?.message).toContain('[REDACTED_EMAIL]');
      expect(event?.message).not.toContain('token=abc');
    });
    for (let index = 2; index < 10; index += 1) await client.mutation(api.operationalEvents.report, payload(`ctx-${index}`));
    await expect(client.mutation(api.operationalEvents.report, payload('over-limit'))).rejects.toThrow(/hız sınırı/);
  });

  it('hata sınıfını (errorName) saklar ve redaksiyondan geçirir', async () => {
    const t = convexTest(schema, modules);
    const { client } = await identity(t);
    await client.mutation(api.operationalEvents.report, { ...payload('render-detail'), errorName: 'TypeError' });
    await t.run(async (ctx) => {
      const event = await ctx.db.query('operationalEvents').first();
      expect(event?.errorName).toBe('TypeError');
    });
    // 200 karakterden uzun errorName reddedilir (kötüye kullanım/PII sızıntısı önlenir).
    await expect(client.mutation(api.operationalEvents.report, { ...payload('render-long'), errorName: 'x'.repeat(201) })).rejects.toThrow();
  });

  it('requires verified admin access for paginated reads and status changes', async () => {
    const t = convexTest(schema, modules);
    const player = await identity(t);
    const unverifiedAdmin = await identity(t, 'admin', false);
    const admin = await identity(t, 'admin', true);
    await player.client.mutation(api.operationalEvents.report, payload());
    const page = { cursor: null, numItems: 10 };
    await expect(player.client.query(api.operationalEvents.list, { paginationOpts: page })).rejects.toThrow();
    await expect(unverifiedAdmin.client.query(api.operationalEvents.list, { paginationOpts: page })).rejects.toThrow(/ACCESS/);
    const listed = await admin.client.query(api.operationalEvents.list, { status: 'open', paginationOpts: page });
    expect(listed.page).toHaveLength(1);
    await admin.client.mutation(api.operationalEvents.setStatus, { eventId: listed.page[0]._id, status: 'resolved', note: 'Düzeltme yayınlandı' });
    expect((await admin.client.query(api.operationalEvents.list, { status: 'resolved', paginationOpts: page })).page).toHaveLength(1);
  });

  it('deletes expired events in resumable bounded batches', async () => {
    const t = convexTest(schema, modules);
    const { playerId } = await identity(t);
    await t.run(async (ctx) => {
      for (let index = 0; index < 105; index += 1) await ctx.db.insert('operationalEvents', {
        fingerprint: `old-${index}`, playerId, source: 'background', severity: 'error', context: 'test', message: 'old', status: 'open',
        occurrences: 1, firstSeenAt: 1, lastSeenAt: 1, expiresAt: 1,
      });
    });
    expect(await t.mutation(internal.operationalEvents.cleanupExpired, {})).toEqual({ deleted: 100, continued: true });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.run(async (ctx) => { expect(await ctx.db.query('operationalEvents').first()).toBeNull(); });
  });
});
