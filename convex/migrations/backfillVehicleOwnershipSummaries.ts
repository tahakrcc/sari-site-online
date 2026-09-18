import { v } from 'convex/values';
import { internal } from '../_generated/api';
import { internalMutation } from '../_generated/server';
import { recordVehicleOwnershipChange } from '../lib/metrics';

const BATCH_SIZE = 100;

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('vehicles').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH_SIZE,
    });
    let processed = 0;
    for (const vehicle of page.page) {
      if (vehicle.ownershipSummaryVersion === 1) continue;
      await recordVehicleOwnershipChange(ctx, vehicle, vehicle);
      await ctx.db.patch(vehicle._id, { ownershipSummaryVersion: 1 });
      processed += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillVehicleOwnershipSummaries.run, {
        cursor: page.continueCursor,
      });
    }
    return { processed, done: page.isDone };
  },
});
