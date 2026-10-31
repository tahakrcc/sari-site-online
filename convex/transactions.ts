import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer } from './lib/players';
import schema from './schema';

const transactionClientValidator = schema.doc('transactions').extend({
  id: v.id('transactions'),
  vehiclePhotoUrl: v.optional(v.string()),
  exchangedVehiclePhotoUrl: v.optional(v.string()),
});

async function toClient(ctx: Parameters<typeof currentPlayer>[0], transaction: Doc<'transactions'>, viewerId: string) {
  let exchangedVehicleTitle = transaction.exchangedVehicleTitle;
  let exchangedVehiclePhotoStorageId = transaction.exchangedVehiclePhotoStorageId;
  // Eski takas kayıtlarında karşı araç fotoğrafı aynı takasın ikinci muhasebe kaydında durur.
  if (transaction.source === 'trade' && transaction.tradeGroupId && transaction.exchangedVehicleGameId && (!exchangedVehicleTitle || !exchangedVehiclePhotoStorageId)) {
    const paired = await ctx.db.query('transactions')
      .withIndex('by_vehicle_completedAt', (q) => q.eq('vehicleGameId', transaction.exchangedVehicleGameId!).eq('completedAt', transaction.completedAt))
      .filter((q) => q.eq(q.field('tradeGroupId'), transaction.tradeGroupId))
      .first();
    if (paired) {
      exchangedVehicleTitle ??= paired.vehicleTitle;
      exchangedVehiclePhotoStorageId ??= paired.vehiclePhotoStorageId;
    }
  }
  const vehiclePhotoUrl = transaction.vehiclePhotoStorageId
    ? (await ctx.storage.getUrl(transaction.vehiclePhotoStorageId) ?? undefined)
    : undefined;
  const exchangedVehiclePhotoUrl = exchangedVehiclePhotoStorageId
    ? (await ctx.storage.getUrl(exchangedVehiclePhotoStorageId) ?? undefined)
    : undefined;
  const { sellerAccounting, ...visibleTransaction } = transaction;
  return { ...visibleTransaction, ...(transaction.sellerId === viewerId ? { sellerAccounting } : {}), id: transaction._id, exchangedVehicleTitle, vehiclePhotoUrl, exchangedVehiclePhotoUrl };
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
    return { ...result, page: await Promise.all(result.page.map((transaction) => toClient(ctx, transaction, player._id))) };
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
    return { ...result, page: await Promise.all(result.page.map((transaction) => toClient(ctx, transaction, player._id))) };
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
    return toClient(ctx, transaction, player._id);
  },
});

export const mineForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), transactionClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const transaction = await ctx.db.query('transactions').withIndex('by_buyer_listing', (q) => q.eq('buyerId', player._id).eq('listingGameId', args.listingGameId)).unique();
    return transaction ? toClient(ctx, transaction, player._id) : null;
  },
});
