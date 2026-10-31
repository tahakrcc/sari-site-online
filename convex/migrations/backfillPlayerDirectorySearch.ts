import { internalMutation } from '../functions';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import { normalizeSearchText } from '../../shared/search';
import { setReleaseBackfillReady } from '../lib/metrics';

const continueBackfill = makeFunctionReference<'mutation', { cursor?: string }, { processed: number; done: boolean }>(
  'migrations/backfillPlayerDirectorySearch:run',
);

// Bir kez başlatılır; oyuncu belgelerini küçük partilerle arama indeksine ekler.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) {
      await setReleaseBackfillReady(ctx, 'directorySearchReadyAt', false);
      await setReleaseBackfillReady(ctx, 'gallerySearchReadyAt', false);
    }
    const result = await ctx.db.query('players').paginate({ cursor: args.cursor ?? null, numItems: 40 });
    let processed = 0;
    for (const player of result.page) {
      const searchText = normalizeSearchText([player.displayName, player.username, player.city, player.gallery?.name ?? ''].join(' '));
      const gallerySearchText = player.gallery ? searchText : '';
      if (player.directorySearchText === searchText && player.gallerySearchText === gallerySearchText) continue;
      await ctx.db.patch(player._id, { directorySearchText: searchText, gallerySearchText });
      processed += 1;
    }
    if (result.isDone) {
      await setReleaseBackfillReady(ctx, 'directorySearchReadyAt', true);
      await setReleaseBackfillReady(ctx, 'gallerySearchReadyAt', true);
    }
    else await ctx.scheduler.runAfter(0, continueBackfill, { cursor: result.continueCursor });
    return { processed, done: result.isDone };
  },
});
