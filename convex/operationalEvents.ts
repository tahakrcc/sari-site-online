import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { internalMutation, mutation, query } from './_generated/server';
import schema from './schema';
import { requireAdmin } from './lib/admin';
import { requirePlayer } from './lib/players';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const DEDUPE_MS = 10 * 60 * 1000;
const CLEANUP_BATCH = 100;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX = 10;

const sourceValidator = v.union(v.literal('render'), v.literal('unhandled'), v.literal('rejection'), v.literal('background'));
const severityValidator = v.union(v.literal('error'), v.literal('fatal'));
const platformValidator = v.union(v.literal('ios'), v.literal('android'), v.literal('web'), v.literal('unknown'));
const statusValidator = v.union(v.literal('open'), v.literal('acknowledged'), v.literal('resolved'));

const SECRET_KEY = /(authorization|auth|token|secret|password|private.?key|cookie|session|email)/i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gi;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PUSH_TOKEN = /(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]/g;
const URL_QUERY = /(https?:\/\/[^\s?#]+)(?:\?[^\s#]*)?(?:#[^\s]*)?/gi;

export function redactOperationalText(value: unknown, key = '', max = 500): string {
  if (SECRET_KEY.test(key)) return '[REDACTED]';
  const text = typeof value === 'string' ? value : value instanceof Error ? value.message : String(value ?? '');
  return text
    .replace(PRIVATE_KEY, '[REDACTED_PRIVATE_KEY]')
    .replace(BEARER, 'Bearer [REDACTED]')
    .replace(JWT, '[REDACTED_TOKEN]')
    .replace(PUSH_TOKEN, '[REDACTED_PUSH_TOKEN]')
    .replace(EMAIL, '[REDACTED_EMAIL]')
    .replace(URL_QUERY, '$1')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .slice(0, max);
}

export function operationalFingerprint(context: string, message: string, stack?: string): string {
  const input = `${context}|${message.split('\n')[0]}|${(stack ?? '').split('\n').slice(0, 3).join('\n')}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `op-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export const report = mutation({
  args: {
    source: sourceValidator,
    severity: severityValidator,
    context: v.string(),
    message: v.string(),
    errorName: v.optional(v.string()),
    stack: v.optional(v.string()),
    breadcrumbs: v.optional(v.array(v.string())),
    platform: v.optional(platformValidator),
    appVersion: v.optional(v.string()),
  },
  returns: v.object({ status: v.union(v.literal('stored'), v.literal('deduped')), fingerprint: v.string() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.context.length > 120 || args.message.length > 4_000 || (args.errorName?.length ?? 0) > 200 || (args.stack?.length ?? 0) > 16_000 || (args.breadcrumbs?.length ?? 0) > 12) {
      throw new Error('Geçersiz operasyon olayı.');
    }
    const now = Date.now();
    const rateKey = `${player._id}:operational-report`;
    const rate = await ctx.db.query('rateLimits').withIndex('by_key', (q) => q.eq('key', rateKey)).unique();
    if (rate && now - rate.windowStart < RATE_WINDOW_MS && rate.count >= RATE_MAX) throw new Error('Operasyon olayı hız sınırı aşıldı.');
    if (!rate) await ctx.db.insert('rateLimits', { key: rateKey, count: 1, windowStart: now });
    else if (now - rate.windowStart >= RATE_WINDOW_MS) await ctx.db.patch(rate._id, { count: 1, windowStart: now });
    else await ctx.db.patch(rate._id, { count: rate.count + 1 });

    const context = redactOperationalText(args.context, 'context', 120);
    const message = redactOperationalText(args.message, 'message', 500);
    const errorName = args.errorName ? redactOperationalText(args.errorName, 'errorName', 80) : undefined;
    const stack = args.stack ? redactOperationalText(args.stack, 'stack', 2_000) : undefined;
    const breadcrumbs = args.breadcrumbs?.slice(0, 8).map((entry) => redactOperationalText(entry, 'breadcrumb', 160));
    const fingerprint = operationalFingerprint(context, message, stack);
    const existing = await ctx.db.query('operationalEvents')
      .withIndex('by_fingerprint_and_lastSeenAt', (q) => q.eq('fingerprint', fingerprint))
      .order('desc').first();
    if (existing && existing.lastSeenAt >= now - DEDUPE_MS && existing.status !== 'resolved') {
      await ctx.db.patch(existing._id, { occurrences: existing.occurrences + 1, lastSeenAt: now, expiresAt: now + RETENTION_MS });
      return { status: 'deduped' as const, fingerprint };
    }
    await ctx.db.insert('operationalEvents', {
      fingerprint, playerId: player._id, source: args.source, severity: args.severity, context, message, errorName, stack, breadcrumbs,
      platform: args.platform, appVersion: args.appVersion ? redactOperationalText(args.appVersion, 'appVersion', 40) : undefined,
      status: 'open', occurrences: 1, firstSeenAt: now, lastSeenAt: now, expiresAt: now + RETENTION_MS,
    });
    return { status: 'stored' as const, fingerprint };
  },
});

export const list = query({
  args: { status: v.optional(statusValidator), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(schema.doc('operationalEvents')),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    return args.status
      ? ctx.db.query('operationalEvents').withIndex('by_status_and_lastSeenAt', (q) => q.eq('status', args.status!)).order('desc').paginate(args.paginationOpts)
      : ctx.db.query('operationalEvents').order('desc').paginate(args.paginationOpts);
  },
});

export const setStatus = mutation({
  args: { eventId: v.id('operationalEvents'), status: v.union(v.literal('acknowledged'), v.literal('resolved')), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error('Olay bulunamadı.');
    const note = redactOperationalText(args.note.trim(), 'resolutionNote', 240);
    if (note.length < 3) throw new Error('Not zorunludur.');
    await ctx.db.patch(event._id, { status: args.status, acknowledgedAt: Date.now(), acknowledgedBy: admin._id, resolutionNote: note });
    return null;
  },
});

const boundedCountValidator = v.object({ count: v.number(), truncated: v.boolean() });
const countBounded = <T,>(rows: T[]) => ({ count: Math.min(rows.length, 100), truncated: rows.length > 100 });

export const health = query({
  // refreshKey: admin panosunun saat-tazeleme anahtarı (24s pencere reaktifliği). Handler yok sayar.
  args: { refreshKey: v.optional(v.number()) },
  returns: v.object({
    incidents: v.object({ open: boundedCountValidator, acknowledged: boundedCountValidator }),
    storeFinalization: v.object({ pending: boundedCountValidator, failed: boundedCountValidator }),
    push: v.object({ failures: boundedCountValidator, historicalFailures: boundedCountValidator, deviceNotRegistered: v.number(), developerErrors: v.number() }),
    accountDeletion: v.object({ queued: boundedCountValidator, running: boundedCountValidator }),
    uploadCleanupQueue: boundedCountValidator,
    replenishment: v.union(v.null(), v.object({ status: v.union(v.literal('idle'), v.literal('running')), errors: v.number(), totalReplacements: v.number(), lastError: v.union(v.string(), v.null()), lastCompletedAt: v.union(v.number(), v.null()) })),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const [open, acknowledged, storePending, storeFailed, recentTicketErrors, recentReceiptErrors, historicalTicketErrors, historicalReceiptErrors, deletionQueued, deletionRunning, uploads, replenishment] = await Promise.all([
      ctx.db.query('operationalEvents').withIndex('by_status_and_lastSeenAt', (q) => q.eq('status', 'open')).order('desc').take(101),
      ctx.db.query('operationalEvents').withIndex('by_status_and_lastSeenAt', (q) => q.eq('status', 'acknowledged')).order('desc').take(101),
      ctx.db.query('storePurchases').withIndex('by_serverFinalizationStatus', (q) => q.eq('serverFinalizationStatus', 'pending')).take(101),
      ctx.db.query('storePurchases').withIndex('by_serverFinalizationStatus', (q) => q.eq('serverFinalizationStatus', 'failed')).take(101),
      ctx.db.query('pushDeliveries').withIndex('by_status_updatedAt', (q) => q.eq('status', 'ticket_error').gte('updatedAt', dayAgo)).take(101),
      ctx.db.query('pushDeliveries').withIndex('by_status_updatedAt', (q) => q.eq('status', 'receipt_error').gte('updatedAt', dayAgo)).take(101),
      ctx.db.query('pushDeliveries').withIndex('by_status_updatedAt', (q) => q.eq('status', 'ticket_error')).order('desc').take(101),
      ctx.db.query('pushDeliveries').withIndex('by_status_updatedAt', (q) => q.eq('status', 'receipt_error')).order('desc').take(101),
      ctx.db.query('accountDeletionJobs').withIndex('by_status', (q) => q.eq('status', 'queued')).take(101),
      ctx.db.query('accountDeletionJobs').withIndex('by_status', (q) => q.eq('status', 'running')).take(101),
      ctx.db.query('listingMediaUploads').withIndex('by_cleanupAt', (q) => q.gt('cleanupAt', 0)).take(101),
      ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', 'system-market-replenishment')).unique(),
    ]);
    const pushFailures = [...recentTicketErrors, ...recentReceiptErrors].slice(0, 101);
    const historicalFailures = [...historicalTicketErrors, ...historicalReceiptErrors].slice(0, 101);
    return {
      incidents: { open: countBounded(open), acknowledged: countBounded(acknowledged) },
      storeFinalization: { pending: countBounded(storePending), failed: countBounded(storeFailed) },
      push: {
        failures: countBounded(pushFailures),
        historicalFailures: countBounded(historicalFailures),
        deviceNotRegistered: pushFailures.filter((row) => row.errorCode === 'DeviceNotRegistered').length,
        developerErrors: pushFailures.filter((row) => row.errorCode === 'DeveloperError').length,
      },
      accountDeletion: { queued: countBounded(deletionQueued), running: countBounded(deletionRunning) },
      uploadCleanupQueue: countBounded(uploads),
      replenishment: replenishment ? { status: replenishment.status, errors: replenishment.errors, totalReplacements: replenishment.totalReplacements, lastError: replenishment.lastError ?? null, lastCompletedAt: replenishment.lastCompletedAt ?? null } : null,
    };
  },
});

export const resolveStale = mutation({
  args: { note: v.string() },
  returns: v.object({ resolved: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const note = redactOperationalText(args.note.trim(), 'resolutionNote', 240);
    if (note.length < 3) throw new Error('Not zorunludur.');
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const rows = await ctx.db.query('operationalEvents')
      .withIndex('by_status_and_lastSeenAt', (q) => q.eq('status', 'open').lt('lastSeenAt', cutoff))
      .take(101);
    for (const event of rows.slice(0, 100)) {
      await ctx.db.patch(event._id, { status: 'resolved', acknowledgedAt: Date.now(), acknowledgedBy: admin._id, resolutionNote: note });
    }
    return { resolved: Math.min(rows.length, 100), hasMore: rows.length > 100 };
  },
});

export const removeFailedPushRegistrations = mutation({
  args: {},
  returns: v.object({ removed: v.number() }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const deliveries = await ctx.db.query('pushDeliveries').order('desc').take(500);
    const byToken = new Map<string, typeof deliveries>();
    for (const delivery of deliveries) byToken.set(delivery.token, [...(byToken.get(delivery.token) ?? []), delivery]);
    let removed = 0;
    for (const [token, rows] of byToken) {
      const failed = rows.filter((row) => row.status === 'ticket_error' || row.status === 'receipt_error');
      const successful = rows.some((row) => row.status === 'receipt_ok');
      const consistentlyInvalid = failed.length >= 2 && failed.every((row) => row.errorCode === 'DeveloperError' || row.errorCode === 'DeviceNotRegistered');
      if (!consistentlyInvalid || successful) continue;
      const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', token)).unique();
      if (!registration) continue;
      const player = await ctx.db.get(registration.playerId);
      await ctx.db.delete(registration._id);
      if (player) await ctx.db.patch(player._id, { pushTokens: (player.pushTokens ?? []).filter((value) => value !== token) });
      removed += 1;
    }
    return { removed };
  },
});

export const cleanupExpired = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number(), continued: v.boolean() }),
  handler: async (ctx) => {
    const expired = await ctx.db.query('operationalEvents').withIndex('by_expiresAt', (q) => q.lte('expiresAt', Date.now())).take(CLEANUP_BATCH);
    for (const event of expired) await ctx.db.delete(event._id);
    const continued = expired.length === CLEANUP_BATCH;
    if (continued) await ctx.scheduler.runAfter(0, internal.operationalEvents.cleanupExpired, {});
    return { deleted: expired.length, continued };
  },
});
