import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer } from './lib/players';

const toClient = (transaction: Doc<'transactions'>) => ({ ...transaction, id: transaction._id });

export const mineAsBuyerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('transactions')
      .withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(toClient) };
  },
});

export const mineAsSellerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('transactions')
      .withIndex('by_seller_completedAt', (q) => q.eq('sellerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(toClient) };
  },
});

export const getMine = query({
  args: { transactionId: v.id('transactions') },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction || (transaction.buyerId !== player._id && transaction.sellerId !== player._id)) return null;
    return toClient(transaction);
  },
});

export const mineForListing = query({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const transaction = await ctx.db.query('transactions').withIndex('by_buyer_listing', (q) => q.eq('buyerId', player._id).eq('listingGameId', args.listingGameId)).unique();
    return transaction ? toClient(transaction) : null;
  },
});
