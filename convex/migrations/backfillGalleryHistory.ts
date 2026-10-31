import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';
import { internalMutation } from '../functions';
import { syncGalleryHistory } from '../lib/galleryHistory';

const nextBatch = makeFunctionReference<'mutation', Record<string, never>, boolean>('migrations/backfillGalleryHistory:run');

// No reset: insertIfDoesNotExist is safe to replay; a live update/delete always
// updates the same entries. A stored cursor prevents duplicate scheduled batches
// from applying an obsolete checkpoint or reporting readiness prematurely.
export const run = internalMutation({
  args: {}, returns: v.boolean(),
  handler: async ctx => {
    let state = await ctx.db.query('galleryHistoryBackfill').withIndex('by_key', q => q.eq('key', 'v1')).unique();
    if (!state) {
      const id = await ctx.db.insert('galleryHistoryBackfill', { key: 'v1', phase: 'transactions', processed: 0 });
      state = (await ctx.db.get(id))!;
    }
    if (state.phase === 'done') return true;
    const page = await ctx.db.query(state.phase).paginate({ cursor: state.cursor ?? null, numItems: 25, maximumBytesRead: 512 * 1024 });
    for (const doc of page.page) await syncGalleryHistory(ctx, state.phase, null, doc);
    const phase = page.isDone
      ? state.phase === 'transactions' ? 'offers' : state.phase === 'offers' ? 'galleryDeals' : 'done'
      : state.phase;
    await ctx.db.patch(state._id, {
      phase, cursor: page.isDone ? undefined : page.continueCursor,
      processed: state.processed + page.page.length, readyAt: phase === 'done' ? Date.now() : undefined,
    });
    if (phase === 'done') {
      await ctx.db.insert('galleryHistoryReady', { key: 'v1', readyAt: Date.now() });
    } else await ctx.scheduler.runAfter(0, nextBatch, {});
    return phase === 'done';
  },
});
