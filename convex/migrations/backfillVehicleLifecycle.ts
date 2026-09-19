import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { internalMutation } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import { insertOwnershipEvent } from '../lib/vehicleOwnershipEvents';
import { galleryDealCancellationFee } from '../lib/galleryDealCancellation';
import { adjustActiveListedVehicleCount } from '../lib/metrics';

const JOB_KEY = 'vehicle-lifecycle-v2';
const BATCH_SIZE = 40;
const runRef = makeFunctionReference<'mutation', { cursor?: string }, { processed: number; insertedEvents: number; isDone: boolean }>(
  'migrations/backfillVehicleLifecycle:run',
);

export const start = internalMutation({
  args: {},
  returns: v.id('vehicleLifecycleBackfillJobs'),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query('vehicleLifecycleBackfillJobs')
      .withIndex('by_key', (q) => q.eq('key', JOB_KEY))
      .unique();
    if (existing) {
      if (existing.status !== 'completed') {
        await ctx.scheduler.runAfter(0, runRef, {});
      }
      return existing._id;
    }
    const now = Date.now();
    const id = await ctx.db.insert('vehicleLifecycleBackfillJobs', {
      key: JOB_KEY,
      status: 'queued',
      processedVehicles: 0,
      insertedEvents: 0,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, runRef, {});
    return id;
  },
});

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), insertedEvents: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const job = await ctx.db
      .query('vehicleLifecycleBackfillJobs')
      .withIndex('by_key', (q) => q.eq('key', JOB_KEY))
      .unique();
    if (job?.status === 'completed') return { processed: 0, insertedEvents: 0, isDone: true };
    const page = await ctx.db.query('vehicles').paginate({
      // Once a durable job exists its stored cursor is authoritative; a stale
      // scheduled retry cannot move the scan backwards or double-count work.
      cursor: job ? job.cursor ?? null : args.cursor ?? null,
      numItems: BATCH_SIZE,
    });
    let insertedEvents = 0;
    let newlyProcessed = 0;
    for (const vehicle of page.page) {
      if (vehicle.ownershipEventsVersion !== 1 || vehicle.availabilityVersion !== 1 || vehicle.garageCapacityVersion !== 1) newlyProcessed += 1;
      for (const record of vehicle.ownershipHistory) {
        const eventKey = `${vehicle.gameId}:legacy:${record.id}`;
        const existing = await ctx.db
          .query('vehicleOwnershipEvents')
          .withIndex('by_eventKey', (q) => q.eq('eventKey', eventKey))
          .unique();
        if (!existing) {
          await insertOwnershipEvent(ctx, { eventKey, vehicleGameId: vehicle.gameId, record, source: 'migration' });
          insertedEvents += 1;
        }
      }
      const [listing, pendingDeal, counteredDeal, pendingTrade, counteredTrade, condition] = await Promise.all([
        ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first(),
        ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'pending').eq('initiatedBy', 'seller')).first(),
        ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'countered').eq('initiatedBy', 'seller')).first(),
        ctx.db.query('tradeOffers').withIndex('by_offeredVehicle_status_expiresAt', (q) => q.eq('offeredVehicleGameId', vehicle.gameId).eq('status', 'pending').gt('expiresAt', Date.now())).first(),
        ctx.db.query('tradeOffers').withIndex('by_offeredVehicle_status_expiresAt', (q) => q.eq('offeredVehicleGameId', vehicle.gameId).eq('status', 'countered').gt('expiresAt', Date.now())).first(),
        ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId)).first(),
      ]);
      const deal = pendingDeal ?? counteredDeal;
      const trade = pendingTrade ?? counteredTrade;
      if (
        vehicle.garageCapacityVersion !== 1
        && vehicle.ownerType === 'player'
        && vehicle.deletionArchiveState === undefined
      ) {
        await adjustActiveListedVehicleCount(
          ctx,
          vehicle.ownerId as Id<'players'>,
          listing ? 1 : 0,
        );
      }
      await ctx.db.patch(vehicle._id, {
        ownershipEventsVersion: 1,
        availabilityVersion: 1,
        garageCapacityVersion: 1,
        availability: {
          activeListingGameId: listing?.gameId,
          activeGalleryDealId: deal?._id,
          activeGalleryName: deal?.galleryName,
          activeGalleryStatus: deal?.status === 'pending' || deal?.status === 'countered' ? deal.status : undefined,
          activeGalleryMode: deal?.mode,
          activeGalleryPrice: deal ? (deal.status === 'countered' ? deal.counterPrice ?? deal.price : deal.price) : undefined,
          activeGalleryCommissionRate: deal ? (deal.status === 'countered' ? deal.counterCommissionRate ?? deal.commissionRate : deal.commissionRate) : undefined,
          activeGalleryCancellationFee: deal ? galleryDealCancellationFee(deal) : undefined,
          activeTradeOfferId: trade?._id,
          activeTradeExpiresAt: trade?.expiresAt,
          hasUnrepairedDamage: (condition?.damagedParts?.length ?? 0) > 0,
          partsOnly: Boolean(condition && condition.repairAttemptOutcome === 'failed' && condition.repairAttemptVersion === (condition.damageVersion ?? 0)),
          hasScrapHistory: vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap' || record.ownerId === 'system-scrap-parts'),
          updatedAt: Date.now(),
        },
      });
    }
    const now = Date.now();
    const processedVehicles = (job?.processedVehicles ?? 0) + newlyProcessed;
    const totalEvents = (job?.insertedEvents ?? 0) + insertedEvents;
    if (job) {
      await ctx.db.patch(job._id, {
        status: page.isDone ? 'completed' : 'running',
        cursor: page.isDone ? undefined : page.continueCursor,
        processedVehicles,
        insertedEvents: totalEvents,
        updatedAt: now,
        completedAt: page.isDone ? now : undefined,
        lastError: undefined,
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, runRef, { cursor: page.continueCursor });
    }
    return { processed: newlyProcessed, insertedEvents, isDone: page.isDone };
  },
});
