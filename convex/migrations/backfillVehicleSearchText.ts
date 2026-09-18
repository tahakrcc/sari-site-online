import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalMutation } from '../_generated/server';
import { vehicleSearchText } from '../lib/metrics';

// Mevcut araçlara garaj araması için normalize searchText alanını taşır.
// Marka/model/trim/yıl sabit olduğundan yalnız eksik olanları doldurur; tekrar
// çalıştırmak veya yarıda kalan işi sürdürmek dolu satırları atlar (idempotent).
const BATCH = 200;
const continueBackfill = makeFunctionReference<
  'mutation',
  { cursor?: string },
  { scanned: number; patched: number; isDone: boolean }
>('migrations/backfillVehicleSearchText:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), patched: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('vehicles').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let patched = 0;
    for (const vehicle of page.page) {
      if (vehicle.searchText !== undefined) continue;
      await ctx.db.patch(vehicle._id, { searchText: vehicleSearchText(vehicle) });
      patched += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, continueBackfill, { cursor: page.continueCursor });
    }
    return { scanned: page.page.length, patched, isDone: page.isDone };
  },
});
