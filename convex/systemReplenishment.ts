import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { query, type MutationCtx } from './_generated/server';
import { requireAdmin } from './lib/admin';
import { createSystemListingFromModel, relistDeletionPoolVehicle } from './lib/systemGeneration';

const STATE_KEY = 'system-market-replenishment';
const SLOT_BATCH = 8;
const STALE_RUN_MS = 5 * 60 * 1000;

const triggerReasonValidator = v.union(v.literal('cron'), v.literal('listing_closed'), v.literal('admin'), v.literal('continuation'));
const triggerResultValidator = v.object({ scheduled: v.boolean(), runId: v.string() });
const batchResultValidator = v.object({ completed: v.boolean(), processed: v.number(), reusedFromPool: v.number(), generated: v.number(), errors: v.number() });
const slotResultValidator = v.object({
  source: v.union(v.literal('active'), v.literal('deletion_pool'), v.literal('generated')),
  vehicleGameId: v.string(),
  listingGameId: v.string(),
});

async function startRun(ctx: MutationCtx, reason: 'cron' | 'listing_closed' | 'admin' | 'continuation') {
  const now = Date.now();
  const state = await ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', STATE_KEY)).unique();
  if (state?.status === 'running' && (state.lastHeartbeatAt ?? state.lastStartedAt ?? 0) > now - STALE_RUN_MS && state.runId) {
    return { scheduled: false, runId: state.runId };
  }
  const runId = crypto.randomUUID();
  if (state) {
    await ctx.db.patch(state._id, {
      status: 'running', runId, triggerReason: reason, processed: 0, reusedFromPool: 0, generated: 0, errors: 0,
      lastStartedAt: now, lastHeartbeatAt: now, lastError: undefined, lastErrorAt: undefined,
    });
  } else {
    await ctx.db.insert('systemReplenishmentState', {
      key: STATE_KEY, status: 'running', runId, triggerReason: reason, processed: 0, reusedFromPool: 0, generated: 0,
      errors: 0, totalReplacements: 0, lastStartedAt: now, lastHeartbeatAt: now,
    });
  }
  await ctx.scheduler.runAfter(0, internal.systemReplenishment.processBatch, { runId });
  return { scheduled: true, runId };
}

export const trigger = internalMutation({
  args: { reason: triggerReasonValidator },
  returns: triggerResultValidator,
  handler: async (ctx, args) => startRun(ctx, args.reason),
});

export const triggerNow = mutation({
  args: {},
  returns: triggerResultValidator,
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return startRun(ctx, 'admin');
  },
});

export const replenishSlot = internalMutation({
  args: { slotId: v.id('systemGenerationSlots') },
  returns: slotResultValidator,
  handler: async (ctx, args) => {
    const slot = await ctx.db.get(args.slotId);
    if (!slot) throw new Error('İkmal slotu bulunamadı.');
    const now = Date.now();
    const currentListing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', slot.listingGameId)).unique();
    if (currentListing?.status === 'active') {
      await ctx.db.patch(slot._id, { lastCheckedAt: now, lastError: undefined, lastErrorAt: undefined });
      return { source: 'active' as const, vehicleGameId: slot.vehicleGameId, listingGameId: slot.listingGameId };
    }
    const catalog = await ctx.db.get(slot.catalogId);
    if (!catalog) throw new Error(`Slot katalog kaydı bulunamadı: ${slot.catalogId}`);
    const pooled = await ctx.db
      .query('vehicles')
      .withIndex('by_pool_eligible_brand_model_year', (q) =>
        q.eq('deletionArchiveState', 'pool').eq('eligibleForReplenishment', true)
          .eq('brand', catalog.brand).eq('model', catalog.model).eq('year', slot.year))
      .first();
    const replacement = pooled
      ? await relistDeletionPoolVehicle(ctx, pooled, catalog, now)
      : await createSystemListingFromModel(ctx, catalog, now, slot.year);
    const source = pooled ? ('deletion_pool' as const) : ('generated' as const);
    await ctx.db.patch(slot._id, {
      vehicleGameId: replacement.vehicleGameId,
      listingGameId: replacement.listingGameId,
      replacementCount: (slot.replacementCount ?? 0) + 1,
      lastCheckedAt: now,
      lastReplenishedAt: now,
      lastReplenishmentSource: source,
      lastError: undefined,
      lastErrorAt: undefined,
    });
    return { source, ...replacement };
  },
});

export const processBatch = internalMutation({
  args: { runId: v.string() },
  returns: batchResultValidator,
  handler: async (ctx, args) => {
    const state = await ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', STATE_KEY)).unique();
    if (!state || state.status !== 'running' || state.runId !== args.runId) {
      return { completed: true, processed: 0, reusedFromPool: 0, generated: 0, errors: 0 };
    }
    const page = await ctx.db.query('systemGenerationSlots').withIndex('by_slotKey').order('asc').paginate({ numItems: SLOT_BATCH, cursor: state.cursor ?? null });
    let processed = 0;
    let reusedFromPool = 0;
    let generated = 0;
    let errors = 0;
    let lastError: string | undefined;
    for (const slot of page.page) {
      try {
        const result: { source: 'active' | 'deletion_pool' | 'generated'; vehicleGameId: string; listingGameId: string } = await ctx.runMutation(
          internal.systemReplenishment.replenishSlot,
          { slotId: slot._id },
          // Includes the atomic component counter writes; still bounded per slot.
          { transactionLimits: { documentsRead: 64, documentsWritten: 24, databaseQueries: 32 } },
        );
        if (result.source === 'deletion_pool') reusedFromPool += 1;
        if (result.source === 'generated') generated += 1;
      } catch (error) {
        errors += 1;
        lastError = error instanceof Error ? error.message.slice(0, 240) : 'Bilinmeyen ikmal hatası';
        await ctx.db.patch(slot._id, { lastCheckedAt: Date.now(), lastError, lastErrorAt: Date.now() });
      }
      processed += 1;
    }
    const now = Date.now();
    const completed = page.isDone;
    const nextProcessed = state.processed + processed;
    const nextPool = state.reusedFromPool + reusedFromPool;
    const nextGenerated = state.generated + generated;
    const nextErrors = state.errors + errors;
    const replacements = reusedFromPool + generated;
    await ctx.db.patch(state._id, {
      status: completed ? 'idle' : 'running',
      runId: completed ? undefined : args.runId,
      cursor: completed ? undefined : page.continueCursor,
      triggerReason: completed ? state.triggerReason : 'continuation',
      processed: nextProcessed,
      reusedFromPool: nextPool,
      generated: nextGenerated,
      errors: nextErrors,
      totalReplacements: state.totalReplacements + replacements,
      lastHeartbeatAt: now,
      lastCompletedAt: completed ? now : state.lastCompletedAt,
      lastError: lastError ?? state.lastError,
      lastErrorAt: lastError ? now : state.lastErrorAt,
    });
    if (!completed) await ctx.scheduler.runAfter(0, internal.systemReplenishment.processBatch, { runId: args.runId });
    return { completed, processed, reusedFromPool, generated, errors };
  },
});

const statusValidator = v.union(v.null(), v.object({
  status: v.union(v.literal('idle'), v.literal('running')),
  runId: v.union(v.string(), v.null()),
  processed: v.number(),
  reusedFromPool: v.number(),
  generated: v.number(),
  errors: v.number(),
  totalReplacements: v.number(),
  lastStartedAt: v.union(v.number(), v.null()),
  lastHeartbeatAt: v.union(v.number(), v.null()),
  lastCompletedAt: v.union(v.number(), v.null()),
  lastError: v.union(v.string(), v.null()),
  lastErrorAt: v.union(v.number(), v.null()),
}));

export const status = query({
  args: {},
  returns: statusValidator,
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const state = await ctx.db.query('systemReplenishmentState').withIndex('by_key', (q) => q.eq('key', STATE_KEY)).unique();
    return state ? {
      status: state.status,
      runId: state.runId ?? null,
      processed: state.processed,
      reusedFromPool: state.reusedFromPool,
      generated: state.generated,
      errors: state.errors,
      totalReplacements: state.totalReplacements,
      lastStartedAt: state.lastStartedAt ?? null,
      lastHeartbeatAt: state.lastHeartbeatAt ?? null,
      lastCompletedAt: state.lastCompletedAt ?? null,
      lastError: state.lastError ?? null,
      lastErrorAt: state.lastErrorAt ?? null,
    } : null;
  },
});
