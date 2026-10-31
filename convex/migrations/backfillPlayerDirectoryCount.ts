import { internalMutation } from '../functions';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';


import { markDirectoryCountReady, reconcileDirectoryMembership } from '../lib/metrics';

const BATCH = 40;
const continueBackfill = makeFunctionReference<'mutation', { cursor?: string }, { processed: number; done: boolean }>(
  'migrations/backfillPlayerDirectoryCount:run',
);

// Canlı kayıt/rol/hesap değişimleri aynı üyelik işaretini günceller. Bu tarama
// yeniden başlasa veya bir sayfa tekrarlansa bile oyuncu ikinci kez sayılmaz.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) {
      const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
      if (metrics) await ctx.db.patch(metrics._id, { directoryCountReadyAt: undefined });
    }
    const page = await ctx.db.query('players').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    const processed = await reconcileDirectoryMembership(ctx, page.page);
    if (page.isDone) await markDirectoryCountReady(ctx);
    else await ctx.scheduler.runAfter(0, continueBackfill, { cursor: page.continueCursor });
    return { processed, done: page.isDone };
  },
});
