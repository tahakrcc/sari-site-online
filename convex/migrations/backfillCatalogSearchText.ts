import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { internalMutation } from '../functions';
import { catalogSearchText } from '../lib/catalogSearch';

const BATCH = 200;
const continueBackfill = makeFunctionReference<'mutation', { cursor?: string },
  { scanned: number; patched: number; isDone: boolean }>('migrations/backfillCatalogSearchText:run');

export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), patched: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('vehicleCatalog').paginate({
      cursor: args.cursor ?? null,
      numItems: BATCH,
    });
    let patched = 0;
    for (const row of page.page) {
      const searchText = catalogSearchText(row.brand, row.model);
      if (row.searchText === searchText) continue;
      await ctx.db.patch(row._id, { searchText });
      patched += 1;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, continueBackfill,
      { cursor: page.continueCursor });
    return { scanned: page.page.length, patched, isDone: page.isDone };
  },
});
