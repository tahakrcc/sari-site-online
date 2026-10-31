import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { wantedVehicleKey } from '../../shared/wantedMatching';
import { setReleaseBackfillReady } from '../lib/metrics';

// Eski garaj kayıtları da yazım biçiminden bağımsız indekslenir.
const BATCH = 100;
const continueBackfill = makeFunctionReference<'mutation', { cursor?: string }, { scanned: number; patched: number; isDone: boolean }>('migrations/backfillWantedVehicleKeys:run');
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), patched: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) await setReleaseBackfillReady(ctx, 'wantedMatchReadyAt', false);
    const page = await ctx.db.query('vehicles').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    let patched = 0;
    for (const vehicle of page.page) {
      const wantedMatchKey = wantedVehicleKey(vehicle.brand, vehicle.model);
      if (vehicle.wantedMatchKey === wantedMatchKey) continue;
      await ctx.db.patch(vehicle._id, { wantedMatchKey });
      patched += 1;
    }
    if (page.isDone) await setReleaseBackfillReady(ctx, 'wantedMatchReadyAt', true);
    else await ctx.scheduler.runAfter(0, continueBackfill, { cursor: page.continueCursor });
    return { scanned: page.page.length, patched, isDone: page.isDone };
  },
});
