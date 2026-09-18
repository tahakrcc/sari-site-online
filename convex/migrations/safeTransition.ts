import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import { internalMutation, mutation, query } from '../_generated/server';
import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { requireAdmin } from '../lib/admin';
import { mergeAvatarUnlocks } from '../../lib/avatarProgression';

const KEY = 'scale_v1' as const;
const PAGE_SIZE = 50;

const phaseValidator = v.union(
  v.literal('operationalMetrics'),
  v.literal('weeklyMetrics'),
  v.literal('contestScores'),
  v.literal('collectibleUnlocks'),
  v.literal('verifyPlayers'),
  v.literal('verifyListings'),
  v.literal('verifyVehicles'),
  v.literal('verifyTransactions'),
  v.literal('verifyReports'),
  v.literal('verifyContest'),
  v.literal('verifyCollectibles'),
  v.literal('done'),
);

const runRef = makeFunctionReference<'mutation', {}, null>('migrations/safeTransition:run');
const operationalRef = makeFunctionReference<'mutation', { reset?: boolean }, unknown>(
  'migrations/backfillOperationalMetrics:run',
);
const weeklyRef = makeFunctionReference<'mutation', {}, unknown>('weeklyMissionMetrics:ensureBackfill');
const contestRef = makeFunctionReference<'mutation', {}, unknown>('garageContest:backfillScores');

const statusValidator = v.object({
  status: v.union(v.literal('not_started'), v.literal('running'), v.literal('completed'), v.literal('failed')),
  phase: v.optional(phaseValidator),
  processed: v.number(),
  ready: v.boolean(),
  mismatchReport: v.array(v.string()),
  updatedAt: v.optional(v.number()),
  completedAt: v.optional(v.number()),
  lastError: v.optional(v.string()),
});

function initialState(now: number): Omit<Doc<'safeMigrationState'>, '_id' | '_creationTime'> {
  return {
    key: KEY,
    status: 'running',
    phase: 'operationalMetrics',
    processed: 0,
    startedAt: now,
    updatedAt: now,
  };
}

async function scheduleNext(ctx: MutationCtx, delay = 0) {
  await ctx.scheduler.runAfter(delay, runRef, {});
}

async function startOrResume(ctx: MutationCtx, reset: boolean) {
  const now = Date.now();
  let state = await ctx.db.query('safeMigrationState').withIndex('by_key', (q) => q.eq('key', KEY)).unique();
  if (reset && state) {
    await ctx.db.delete(state._id);
    state = null;
  }
  if (!state) {
    await ctx.db.insert('safeMigrationState', initialState(now));
  } else if (state.status !== 'completed') {
    await ctx.db.patch(state._id, { status: 'running', lastError: undefined, updatedAt: now });
  }
  await scheduleNext(ctx);
}

export const start = mutation({
  args: { reset: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await startOrResume(ctx, args.reset ?? false);
    return null;
  },
});

export const startInternal = internalMutation({
  args: { reset: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await startOrResume(ctx, args.reset ?? false);
    return null;
  },
});

export const status = query({
  args: {},
  returns: v.union(v.null(), statusValidator),
  handler: async (ctx) => {
    try {
      await requireAdmin(ctx);
    } catch {
      return null;
    }
    const state = await ctx.db.query('safeMigrationState').withIndex('by_key', (q) => q.eq('key', KEY)).unique();
    if (!state) return { status: 'not_started' as const, processed: 0, ready: false, mismatchReport: [] };
    return {
      status: state.status,
      phase: state.phase,
      processed: state.processed,
      ready: state.status === 'completed' && (state.mismatchReport?.length ?? 0) === 0,
      mismatchReport: state.mismatchReport ?? [],
      updatedAt: state.updatedAt,
      completedAt: state.completedAt,
      lastError: state.lastError,
    };
  },
});

function nextVerificationPhase(phase: Doc<'safeMigrationState'>['phase']) {
  const phases: Doc<'safeMigrationState'>['phase'][] = [
    'verifyPlayers',
    'verifyListings',
    'verifyVehicles',
    'verifyTransactions',
    'verifyReports',
    'verifyContest',
    'verifyCollectibles',
    'done',
  ];
  return phases[Math.min(phases.indexOf(phase) + 1, phases.length - 1)];
}

export const run = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const state = await ctx.db.query('safeMigrationState').withIndex('by_key', (q) => q.eq('key', KEY)).unique();
    if (!state || state.status === 'completed' || state.status === 'failed') return null;
    const now = Date.now();

    if (state.phase === 'operationalMetrics') {
      const child = await ctx.db.query('metricsBackfillState').withIndex('by_key', (q) => q.eq('key', 'v1')).unique();
      if (child?.phase === 'done') {
        await ctx.db.patch(state._id, { phase: 'weeklyMetrics', updatedAt: now });
      } else {
        await ctx.scheduler.runAfter(0, operationalRef, {});
      }
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'weeklyMetrics') {
      const child = await ctx.db.query('weeklyMissionMetricsBackfill')
        .withIndex('by_key', (q) => q.eq('key', 'transactions_v1')).unique();
      if (child?.status === 'completed') {
        await ctx.db.patch(state._id, { phase: 'contestScores', updatedAt: now });
      } else {
        await ctx.scheduler.runAfter(0, weeklyRef, {});
      }
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'contestScores') {
      const child = await ctx.db.query('contestScoreBackfillState')
        .withIndex('by_key', (q) => q.eq('key', 'contest_scores_v1')).unique();
      if (child?.status === 'completed') {
        await ctx.db.patch(state._id, { phase: 'collectibleUnlocks', cursor: undefined, updatedAt: now });
      } else {
        await ctx.scheduler.runAfter(0, contestRef, {});
      }
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'collectibleUnlocks') {
      const page = await ctx.db.query('vehicles').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      for (const vehicle of page.page) {
        if (vehicle.ownerType !== 'player' || vehicle.rarity === 'standard') continue;
        const player = await ctx.db.get(vehicle.ownerId as Id<'players'>);
        if (!player || player.accountStatus === 'deleted') continue;
        const unlockedAvatarStyles = mergeAvatarUnlocks(
          player.unlockedAvatarStyles,
          ['collector', `vehicle:${vehicle.gameId}`],
        );
        if (unlockedAvatarStyles.length !== (player.unlockedAvatarStyles ?? []).length) {
          await ctx.db.patch(player._id, { unlockedAvatarStyles });
        }
      }
      await ctx.db.patch(state._id, {
        phase: page.isDone ? 'verifyPlayers' : 'collectibleUnlocks',
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyPlayers') {
      const page = await ctx.db.query('players').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      const values = {
        rawTotalPlayers: (state.rawTotalPlayers ?? 0) + page.page.length,
        rawTotalAdmins: (state.rawTotalAdmins ?? 0) + page.page.filter((player) => player.role !== 'player').length,
        rawTotalGalleries: (state.rawTotalGalleries ?? 0) + page.page.filter((player) => player.gallery).length,
        rawMoneySupply: (state.rawMoneySupply ?? 0) + page.page.reduce((sum, player) => sum + player.balance, 0),
      };
      await ctx.db.patch(state._id, {
        ...values,
        phase: page.isDone ? 'verifyListings' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyListings') {
      const page = await ctx.db.query('listings').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(state._id, {
        rawActiveListings: (state.rawActiveListings ?? 0) + page.page.filter((listing) => listing.status === 'active').length,
        rawSystemListings: (state.rawSystemListings ?? 0)
          + page.page.filter((listing) => listing.status === 'active' && listing.sellerType === 'system').length,
        phase: page.isDone ? 'verifyVehicles' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyVehicles') {
      const page = await ctx.db.query('vehicles').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(state._id, {
        rawTotalVehicles: (state.rawTotalVehicles ?? 0) + page.page.length,
        rawPlayerOwnedVehicles: (state.rawPlayerOwnedVehicles ?? 0)
          + page.page.filter((vehicle) => vehicle.ownerType === 'player').length,
        phase: page.isDone ? 'verifyTransactions' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyTransactions') {
      const page = await ctx.db.query('transactions').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(state._id, {
        rawTransactionsTotal: (state.rawTransactionsTotal ?? 0) + page.page.length,
        rawTotalTradeVolume: (state.rawTotalTradeVolume ?? 0)
          + page.page.reduce((sum, transaction) => sum + transaction.price, 0),
        phase: page.isDone ? 'verifyReports' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyReports') {
      const page = await ctx.db.query('reports').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(state._id, {
        rawOpenReports: (state.rawOpenReports ?? 0) + page.page.filter((report) => report.status === 'open').length,
        phase: page.isDone ? 'verifyContest' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyContest') {
      const page = await ctx.db.query('contestEntries').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      await ctx.db.patch(state._id, {
        contestEntriesMissingScore: (state.contestEntriesMissingScore ?? 0)
          + page.page.filter((entry) => entry.score === undefined || entry.rankingKey === undefined).length,
        phase: page.isDone ? 'verifyCollectibles' : state.phase,
        cursor: page.isDone ? undefined : page.continueCursor,
        processed: state.processed + page.page.length,
        updatedAt: now,
      });
      await scheduleNext(ctx);
      return null;
    }

    if (state.phase === 'verifyCollectibles') {
      const page = await ctx.db.query('vehicles').paginate({ cursor: state.cursor ?? null, numItems: PAGE_SIZE });
      let missing = 0;
      for (const vehicle of page.page) {
        if (vehicle.ownerType !== 'player' || vehicle.rarity === 'standard') continue;
        const player = await ctx.db.get(vehicle.ownerId as Id<'players'>);
        if (!player || player.accountStatus === 'deleted') continue;
        if (!(player.unlockedAvatarStyles ?? []).includes(`vehicle:${vehicle.gameId}`)) missing += 1;
      }
      if (!page.isDone) {
        await ctx.db.patch(state._id, {
          collectibleUnlocksMissing: (state.collectibleUnlocksMissing ?? 0) + missing,
          cursor: page.continueCursor,
          processed: state.processed + page.page.length,
          updatedAt: now,
        });
        await scheduleNext(ctx);
        return null;
      }

      const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
      const missingUnlocks = (state.collectibleUnlocksMissing ?? 0) + missing;
      const mismatches: string[] = [];
      const compare = (label: string, actual: number | undefined, expected: number | undefined) => {
        if (actual !== expected) mismatches.push(`${label}: sayaç=${actual ?? 'yok'}, ham=${expected ?? 'yok'}`);
      };
      compare('Oyuncu', metrics?.totalPlayers, state.rawTotalPlayers);
      compare('Yönetici', metrics?.totalAdmins, state.rawTotalAdmins);
      compare('Galeri', metrics?.totalGalleries, state.rawTotalGalleries);
      compare('Para arzı', metrics?.moneySupply, state.rawMoneySupply);
      compare('Aktif ilan', metrics?.activeListings, state.rawActiveListings);
      compare('Sistem ilanı', metrics?.systemListings, state.rawSystemListings);
      compare('Araç', metrics?.totalVehicles, state.rawTotalVehicles);
      compare('Oyuncu aracı', metrics?.playerOwnedVehicles, state.rawPlayerOwnedVehicles);
      compare('İşlem', metrics?.transactionsTotal, state.rawTransactionsTotal);
      compare('İşlem hacmi', metrics?.totalTradeVolume, state.rawTotalTradeVolume);
      compare('Açık şikâyet', metrics?.openReports, state.rawOpenReports);
      if ((state.contestEntriesMissingScore ?? 0) > 0) {
        mismatches.push(`Yarışma skoru eksik: ${state.contestEntriesMissingScore}`);
      }
      if (missingUnlocks > 0) mismatches.push(`Koleksiyon avatar hakkı eksik: ${missingUnlocks}`);

      await ctx.db.patch(state._id, {
        phase: 'done',
        status: mismatches.length === 0 ? 'completed' : 'failed',
        cursor: undefined,
        collectibleUnlocksMissing: missingUnlocks,
        mismatchReport: mismatches,
        processed: state.processed + page.page.length,
        updatedAt: now,
        completedAt: now,
        lastError: mismatches.length ? 'Eski ve yeni veri toplamları eşleşmedi.' : undefined,
      });
      return null;
    }

    return null;
  },
});
