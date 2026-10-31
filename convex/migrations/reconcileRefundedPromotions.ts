import { internalMutation } from '../functions';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';


import { setReleaseBackfillReady } from '../lib/metrics';
import { revokeRefundedPromotionRights } from '../store';

// Bir satın alma en çok beş bonus hakkı içerir; her aktif ilan için sınırlı
// promosyon zaman çizelgesi okunacağından mutation okuma bütçesini koruruz.
const BATCH = 10;
const continueReconciliation = makeFunctionReference<'mutation', { cursor?: string }, { scanned: number; reconciled: number; done: boolean }>(
  'migrations/reconcileRefundedPromotions:run',
);

// Eski sürümün yalnız kullanılmamış bonusları sildiği iadeleri onarır. Kullanılmış
// haklardaki revokedAt işareti her satın almayı tekrarlı taramaya karşı güvenli kılar.
export const run = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ scanned: v.number(), reconciled: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.cursor === undefined) await setReleaseBackfillReady(ctx, 'refundedPromotionsReadyAt', false);
    const page = await ctx.db.query('storePurchases').paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    let reconciled = 0;
    for (const purchase of page.page) {
      if (purchase.status !== 'refunded' || purchase.bonusPromotionCount <= 0) continue;
      await revokeRefundedPromotionRights(ctx, purchase, Date.now());
      reconciled += 1;
    }
    if (page.isDone) await setReleaseBackfillReady(ctx, 'refundedPromotionsReadyAt', true);
    else await ctx.scheduler.runAfter(0, continueReconciliation, { cursor: page.continueCursor });
    return { scanned: page.page.length, reconciled, done: page.isDone };
  },
});
