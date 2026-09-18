import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer } from './lib/players';
import schema from './schema';

const transactionClientValidator = schema.doc('transactions').extend({
  id: v.id('transactions'),
  vehiclePhotoUrl: v.optional(v.string()),
});

async function toClient(ctx: Parameters<typeof currentPlayer>[0], transaction: Doc<'transactions'>) {
  const vehiclePhotoUrl = transaction.vehiclePhotoStorageId
    ? (await ctx.storage.getUrl(transaction.vehiclePhotoStorageId) ?? undefined)
    : undefined;
  return { ...transaction, id: transaction._id, vehiclePhotoUrl };
}

export const mineAsBuyerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(transactionClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('transactions')
      .withIndex('by_buyer_completedAt', (q) => q.eq('buyerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((transaction) => toClient(ctx, transaction))) };
  },
});

export const mineAsSellerPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(transactionClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('transactions')
      .withIndex('by_seller_completedAt', (q) => q.eq('sellerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((transaction) => toClient(ctx, transaction))) };
  },
});

export const getMine = query({
  args: { transactionId: v.id('transactions') },
  returns: v.union(v.null(), transactionClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction || (transaction.buyerId !== player._id && transaction.sellerId !== player._id)) return null;
    return toClient(ctx, transaction);
  },
});

export const mineForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), transactionClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const transaction = await ctx.db.query('transactions').withIndex('by_buyer_listing', (q) => q.eq('buyerId', player._id).eq('listingGameId', args.listingGameId)).unique();
    return transaction ? toClient(ctx, transaction) : null;
  },
});
