import { query } from './_generated/server';
import { currentPlayer } from './lib/players';

// Girişli oyuncunun alıcı/satıcı olduğu tamamlanmış işlemler.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const asBuyer = await ctx.db
      .query('transactions')
      .withIndex('by_buyer', (q) => q.eq('buyerId', player._id))
      .collect();
    const asSeller = await ctx.db
      .query('transactions')
      .withIndex('by_seller', (q) => q.eq('sellerId', player._id))
      .collect();
    return [...asBuyer, ...asSeller]
      .sort((a, b) => b.completedAt - a.completedAt)
      .map((t) => ({ ...t, id: t._id }));
  },
});
