import { v } from 'convex/values';
import { query } from './_generated/server';
import { requireAdmin } from './lib/admin';

const directionStats = v.object({ recent: v.number(), completed: v.number(),
  active: v.number(), endedWithoutTrade: v.number() });

/** Bounded operational snapshot. Older sessions are intentionally not counted. */
export const recent = query({
  args: {},
  returns: v.object({ sampleLimit: v.number(), buy: directionStats, sell: directionStats }),
  handler: async ctx => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    const sampleLimit = 100;
    const [buys, sells] = await Promise.all([
      ctx.db.query('brokerageSessions').withIndex('by_createdAt').order('desc').take(sampleLimit),
      ctx.db.query('brokerageSaleSessions').withIndex('by_createdAt').order('desc').take(sampleLimit),
    ]);
    const buyCompleted = buys.filter(row => row.status === 'purchased').length;
    const buyActive = buys.filter(row => ['searching', 'found', 'negotiating', 'agreed'].includes(row.status)).length;
    const sellCompleted = sells.filter(row => row.status === 'sold').length;
    const sellActive = sells.filter(row => ['traveling', 'ready', 'negotiating', 'agreed'].includes(row.status)).length;
    return { sampleLimit,
      buy: { recent: buys.length, completed: buyCompleted, active: buyActive,
        endedWithoutTrade: buys.length - buyCompleted - buyActive },
      sell: { recent: sells.length, completed: sellCompleted, active: sellActive,
        endedWithoutTrade: sells.length - sellCompleted - sellActive } };
  },
});
