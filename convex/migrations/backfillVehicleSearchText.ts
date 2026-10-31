import { internalMutation } from '../functions';
import { v } from 'convex/values';
import { internal } from '../_generated/api';

import { vehicleSearchText } from '../lib/metrics';
import { setReleaseBackfillReady } from '../lib/metrics';

// Mevcut araçların arama alanını model kodu yazım biçimleriyle yeniler.
// Aynı metne sahip satırları atladığı için tekrar çalıştırmak güvenlidir.
const BATCH = 200;
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), patched: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) await setReleaseBackfillReady(ctx, 'vehicleSearchReadyAt', false);
    const page = await ctx.db.query('vehicles').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let patched = 0;
    for (const vehicle of page.page) {
      const searchText = vehicleSearchText(vehicle);
      if (vehicle.searchText === searchText) continue;
      await ctx.db.patch(vehicle._id, { searchText });
      patched += 1;
    }
    if (page.isDone) await setReleaseBackfillReady(ctx, 'vehicleSearchReadyAt', true);
    else await ctx.scheduler.runAfter(0, internal.migrations.backfillVehicleSearchText.run, { cursor: page.continueCursor });
    return { scanned: page.page.length, patched, isDone: page.isDone };
  },
});
