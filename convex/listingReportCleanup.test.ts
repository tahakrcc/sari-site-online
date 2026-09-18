/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';

import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');
const makeTest = () => convexTest(schema, modules);
const processCleanup = makeFunctionReference<
  'mutation',
  { jobId: Id<'listingReportCleanupJobs'> },
  { processed: number; reviewed: number; completed: boolean }
>('lib/listingReportCleanup:process');
const recoverStaleCleanup = makeFunctionReference<'mutation', Record<string, never>, number>(
  'lib/listingReportCleanup:recoverStale',
);

async function seedReports(
  count: number,
  options: { reviewed?: number; listingGameId?: string } = {},
) {
  const t = makeTest();
  const listingGameId = options.listingGameId ?? 'cleanup-listing';
  const reviewed = options.reviewed ?? 0;
  const setup = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    const reporterId = await ctx.db.insert('players', {
      userId,
      role: 'player',
      displayName: 'Reporter',
      username: 'reporter',
      avatarInitials: 'RP',
      city: 'İstanbul',
      balance: 0,
      xp: 0,
      level: 1,
      levelTitle: 'Yeni',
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
    });
    for (let index = 0; index < count; index += 1) {
      await ctx.db.insert('reports', {
        listingGameId,
        reporterId,
        reason: `reason-${index}`,
        status: index < reviewed ? 'reviewed' : 'open',
        createdAt: Date.now() + index,
      });
    }
    await ctx.db.insert('systemMetrics', {
      key: 'global',
      totalPlayers: 1,
      totalAdmins: 0,
      totalGalleries: 0,
      totalVehicles: 0,
      playerOwnedVehicles: 0,
      activeListings: 0,
      systemListings: 0,
      openReports: count - reviewed,
      moneySupply: 0,
      transactionsTotal: 0,
      totalTradeVolume: 0,
      updatedAt: Date.now(),
    });
    const jobId = await ctx.db.insert('listingReportCleanupJobs', {
      listingGameId,
      status: 'queued',
      processed: 0,
      reviewed: 0,
      retryCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { jobId, reporterId };
  });
  return { t, listingGameId, ...setup };
}

async function cleanupState(
  t: ReturnType<typeof makeTest>,
  jobId: Id<'listingReportCleanupJobs'>,
  listingGameId: string,
) {
  return t.run(async (ctx) => {
    const job = await ctx.db.get(jobId);
    const open = await ctx.db.query('reports')
      .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
      .filter((q) => q.eq(q.field('status'), 'open'))
      .collect();
    const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
    return { job, openCount: open.length, openReports: metrics?.openReports };
  });
}

describe('listing report cleanup jobs', () => {
  it('reviews more than 500 reports in durable cursor batches', async () => {
    const { t, jobId, listingGameId } = await seedReports(521);
    for (let batch = 0; batch < 6; batch += 1) {
      const result = await t.mutation(processCleanup, { jobId });
      expect(result.processed).toBe(75);
      expect(result.completed).toBe(false);
    }
    expect(await t.mutation(processCleanup, { jobId }))
      .toEqual({ processed: 71, reviewed: 71, completed: true });
    expect(await cleanupState(t, jobId, listingGameId)).toMatchObject({
      job: { status: 'completed', processed: 521, reviewed: 521 },
      openCount: 0,
      openReports: 0,
    });
  }, 30_000);

  it('continues from its saved cursor after interruption and ignores completed reruns', async () => {
    const { t, jobId, listingGameId } = await seedReports(181, { reviewed: 6 });
    expect(await t.mutation(processCleanup, { jobId }))
      .toEqual({ processed: 75, reviewed: 69, completed: false });
    const interrupted = await cleanupState(t, jobId, listingGameId);
    expect(interrupted).toMatchObject({
      job: { status: 'running', processed: 75, reviewed: 69, cursor: expect.any(String) },
      openCount: 106,
      openReports: 106,
    });

    await t.mutation(processCleanup, { jobId });
    await t.mutation(processCleanup, { jobId });
    const completed = await cleanupState(t, jobId, listingGameId);
    expect(completed).toMatchObject({
      job: { status: 'completed', processed: 181, reviewed: 175 },
      openCount: 0,
      openReports: 0,
    });

    expect(await t.mutation(processCleanup, { jobId }))
      .toEqual({ processed: 0, reviewed: 0, completed: true });
    expect(await cleanupState(t, jobId, listingGameId)).toEqual(completed);
  });

  it('recovers stale work without losing its cursor or counters', async () => {
    const { t, jobId, listingGameId } = await seedReports(120);
    await t.mutation(processCleanup, { jobId });
    const saved = await cleanupState(t, jobId, listingGameId);
    await t.run(async (ctx) => {
      await ctx.db.patch(jobId, { updatedAt: Date.now() - 10 * 60 * 1000 });
    });

    expect(await t.mutation(recoverStaleCleanup, {})).toBe(1);
    const recovered = await cleanupState(t, jobId, listingGameId);
    expect(recovered).toMatchObject({
      job: {
        status: 'queued',
        cursor: saved.job?.cursor,
        processed: 75,
        reviewed: 75,
        retryCount: 1,
      },
      openCount: 45,
      openReports: 45,
    });
    await t.mutation(processCleanup, { jobId });
    expect(await cleanupState(t, jobId, listingGameId)).toMatchObject({
      job: { status: 'completed', processed: 120, reviewed: 120 },
      openCount: 0,
      openReports: 0,
    });
  });
});
