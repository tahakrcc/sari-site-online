import { internalMutation } from '../functions';
import { assertLegacyMetricRebuildAllowed } from '../lib/shardedMetrics';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import type { Doc } from '../_generated/dataModel';

import { enqueueGalleryMetricsJob, enqueueListingFavoriteJob } from './operationalMetricsJobs';

const BATCH = 50;

const phaseValidator = v.union(
  v.literal('players'),
  v.literal('listings'),
  v.literal('vehicles'),
  v.literal('transactions'),
  v.literal('reports'),
  v.literal('galleries'),
  v.literal('listingFavorites'),
  v.literal('done'),
);

type Phase = Doc<'metricsBackfillState'>['phase'];

const continueBackfill = makeFunctionReference<
  'mutation',
  { reset?: boolean },
  { phase: Phase; processed: number; done: boolean }
>('migrations/backfillOperationalMetrics:run');

function initialState(now: number): Omit<Doc<'metricsBackfillState'>, '_id' | '_creationTime'> {
  return {
    key: 'v1',
    phase: 'players',
    processed: 0,
    totalPlayers: 0,
    totalAdmins: 0,
    totalGalleries: 0,
    moneySupply: 0,
    activeListings: 0,
    systemListings: 0,
    totalVehicles: 0,
    playerOwnedVehicles: 0,
    transactionsTotal: 0,
    totalTradeVolume: 0,
    openReports: 0,
    startedAt: now,
    updatedAt: now,
  };
}

function nextPhase(phase: Phase): Phase {
  const phases: Phase[] = [
    'players',
    'listings',
    'vehicles',
    'transactions',
    'reports',
    'galleries',
    'listingFavorites',
    'done',
  ];
  return phases[Math.min(phases.indexOf(phase) + 1, phases.length - 1)];
}

// Küçük, zamanlanmış partilerle çalışır; yarıda kalırsa metricsBackfillState
// belgesindeki cursor'dan devam eder. `reset: true` yalnızca ilerleme belgesini
// sıfırlar; hedef sayaçlar her kayıt için tam değerle upsert edildiğinden güvenlidir.
export const run = internalMutation({
  args: { reset: v.optional(v.boolean()) },
  returns: v.object({ phase: phaseValidator, processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args): Promise<{ phase: Phase; processed: number; done: boolean }> => {
    await assertLegacyMetricRebuildAllowed(ctx);
    const now = Date.now();
    let state = await ctx.db
      .query('metricsBackfillState')
      .withIndex('by_key', (q) => q.eq('key', 'v1'))
      .unique();

    if (args.reset && state) {
      await ctx.db.delete(state._id);
      state = null;
    }
    if (!state) {
      const stateId = await ctx.db.insert('metricsBackfillState', initialState(now));
      state = await ctx.db.get(stateId);
      if (!state) throw new Error('Metrik migration durumu oluşturulamadı.');
    }
    if (state.phase === 'done') return { phase: 'done', processed: state.processed, done: true };

    if ((state.phase === 'galleries' || state.phase === 'listingFavorites') && state.scanCompleted) {
      if ((state.pendingJobs ?? 0) > 0) {
        await ctx.scheduler.runAfter(0, continueBackfill, {});
        return { phase: state.phase, processed: state.processed, done: false };
      }
      const phase = nextPhase(state.phase);
      if (phase === 'done') {
        const existing = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
        const values = {
          key: 'global' as const,
          totalPlayers: state.totalPlayers,
          totalAdmins: state.totalAdmins,
          totalGalleries: state.totalGalleries,
          moneySupply: state.moneySupply,
          activeListings: state.activeListings,
          systemListings: state.systemListings,
          totalVehicles: state.totalVehicles,
          playerOwnedVehicles: state.playerOwnedVehicles,
          transactionsTotal: state.transactionsTotal,
          totalTradeVolume: state.totalTradeVolume,
          openReports: state.openReports,
          updatedAt: now,
          backfilledAt: now,
        };
        if (existing) await ctx.db.patch(existing._id, values);
        else await ctx.db.insert('systemMetrics', values);
        await ctx.db.patch(state._id, {
          phase,
          cursor: undefined,
          pendingJobs: 0,
          scanCompleted: false,
          updatedAt: now,
          completedAt: now,
        });
        return { phase, processed: state.processed, done: true };
      }
      await ctx.db.patch(state._id, {
        phase,
        cursor: undefined,
        pendingJobs: 0,
        scanCompleted: false,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, continueBackfill, {});
      return { phase, processed: state.processed, done: false };
    }

    const tableName = state.phase === 'galleries'
      ? 'players'
      : state.phase === 'listingFavorites'
        ? 'listings'
        : state.phase;
    const page = await ctx.db.query(tableName).paginate({
      cursor: state.cursor ?? null,
      numItems: state.phase === 'galleries' || state.phase === 'listingFavorites' ? 10 : BATCH,
    });

    const totals = {
      totalPlayers: state.totalPlayers,
      totalAdmins: state.totalAdmins,
      totalGalleries: state.totalGalleries,
      moneySupply: state.moneySupply,
      activeListings: state.activeListings,
      systemListings: state.systemListings,
      totalVehicles: state.totalVehicles,
      playerOwnedVehicles: state.playerOwnedVehicles,
      transactionsTotal: state.transactionsTotal,
      totalTradeVolume: state.totalTradeVolume,
      openReports: state.openReports,
    };

    let jobsCreated = 0;
    if (state.phase === 'players') {
      for (const player of page.page as Doc<'players'>[]) {
        totals.totalPlayers += 1;
        totals.totalAdmins += player.role === 'player' ? 0 : 1;
        totals.totalGalleries += player.gallery ? 1 : 0;
        totals.moneySupply += player.balance;
      }
    } else if (state.phase === 'listings') {
      for (const listing of page.page as Doc<'listings'>[]) {
        if (listing.status === 'active') totals.activeListings += 1;
        if (listing.status === 'active' && listing.sellerType === 'system') totals.systemListings += 1;
      }
    } else if (state.phase === 'vehicles') {
      for (const vehicle of page.page as Doc<'vehicles'>[]) {
        totals.totalVehicles += 1;
        totals.playerOwnedVehicles += vehicle.ownerType === 'player' ? 1 : 0;
      }
    } else if (state.phase === 'transactions') {
      for (const transaction of page.page as Doc<'transactions'>[]) {
        totals.transactionsTotal += 1;
        totals.totalTradeVolume += transaction.price;
      }
    } else if (state.phase === 'reports') {
      for (const report of page.page as Doc<'reports'>[]) totals.openReports += report.status === 'open' ? 1 : 0;
    } else if (state.phase === 'galleries') {
      for (const player of page.page as Doc<'players'>[]) {
        if (!player.gallery) continue;
        const job = await enqueueGalleryMetricsJob(ctx, player._id);
        if (!job.completed) jobsCreated += 1;
      }
      if (jobsCreated > 0) await ctx.db.patch(state._id, { pendingJobs: (state.pendingJobs ?? 0) + jobsCreated });
    } else if (state.phase === 'listingFavorites') {
      for (const listing of page.page as Doc<'listings'>[]) {
        const job = await enqueueListingFavoriteJob(ctx, listing.gameId);
        if (!job.completed) jobsCreated += 1;
      }
      if (jobsCreated > 0) await ctx.db.patch(state._id, { pendingJobs: (state.pendingJobs ?? 0) + jobsCreated });
    }

    const processed = state.processed + page.page.length;
    if (!page.isDone) {
      await ctx.db.patch(state._id, { ...totals, cursor: page.continueCursor, processed, updatedAt: now });
      await ctx.scheduler.runAfter(0, continueBackfill, {});
      return { phase: state.phase, processed, done: false };
    }

    const pendingJobs = (state.pendingJobs ?? 0) + jobsCreated;
    if ((state.phase === 'galleries' || state.phase === 'listingFavorites') && pendingJobs > 0) {
      await ctx.db.patch(state._id, { pendingJobs, scanCompleted: true, cursor: undefined, processed, updatedAt: now });
      await ctx.scheduler.runAfter(0, continueBackfill, {});
      return { phase: state.phase, processed, done: false };
    }

    const phase = nextPhase(state.phase);
    if (phase === 'done') {
      const existing = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
      const values = { key: 'global' as const, ...totals, updatedAt: now, backfilledAt: now };
      if (existing) await ctx.db.patch(existing._id, values);
      else await ctx.db.insert('systemMetrics', values);
      await ctx.db.patch(state._id, { ...totals, phase, cursor: undefined, processed, updatedAt: now, completedAt: now });
      return { phase, processed, done: true };
    }

    await ctx.db.patch(state._id, {
      ...totals,
      phase,
      cursor: undefined,
      pendingJobs: 0,
      scanCompleted: false,
      processed,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, continueBackfill, {});
    return { phase, processed, done: false };
  },
});
