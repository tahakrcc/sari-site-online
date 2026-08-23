import { MutationCtx, QueryCtx } from '../_generated/server';

export async function getSystemStats(ctx: QueryCtx) {
  const stats = await ctx.db
    .query('systemStats')
    .withIndex('by_type', (q) => q.eq('type', 'singleton'))
    .unique();

  if (stats) return stats;

  return {
    totalScrapIncome: 0,
    totalScrapExpenses: 0,
    totalListingFees: 0,
  };
}

export async function updateSystemStats(
  ctx: MutationCtx,
  updates: {
    scrapIncome?: number;
    scrapExpense?: number;
    listingFee?: number;
  }
) {
  const stats = await ctx.db
    .query('systemStats')
    .withIndex('by_type', (q) => q.eq('type', 'singleton'))
    .unique();

  if (stats) {
    await ctx.db.patch(stats._id, {
      totalScrapIncome: stats.totalScrapIncome + (updates.scrapIncome || 0),
      totalScrapExpenses: stats.totalScrapExpenses + (updates.scrapExpense || 0),
      totalListingFees: stats.totalListingFees + (updates.listingFee || 0),
    });
  } else {
    await ctx.db.insert('systemStats', {
      type: 'singleton',
      totalScrapIncome: updates.scrapIncome || 0,
      totalScrapExpenses: updates.scrapExpense || 0,
      totalListingFees: updates.listingFee || 0,
    });
  }
}
