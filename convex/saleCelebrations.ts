import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import schema from './schema';

export const pending = query({
  args: {},
  returns: v.object({ items: v.array(schema.doc('saleCelebrations')), hasMore: v.boolean() }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { items: [], hasMore: false };
    const rows = await ctx.db.query('saleCelebrations')
      .withIndex('by_seller_pending', (q) => q.eq('sellerId', player._id).eq('pending', true))
      .take(21);
    return { items: rows.slice(0, 20), hasMore: rows.length > 20 };
  },
});

export const markViewed = mutation({
  args: { ids: v.array(v.id('saleCelebrations')) },
  returns: v.null(),
  handler: async (ctx, { ids }) => {
    const player = await requirePlayer(ctx);
    if (ids.length > 20) throw new Error('Bir seferde en fazla 20 satış onaylanabilir.');
    const rows = await Promise.all([...new Set(ids)].map((id) => ctx.db.get(id)));
    if (rows.some((row) => !row || row.sellerId !== player._id)) throw new Error('Bu satış sana ait değil.');
    for (const row of rows) {
      if (row?.pending) await ctx.db.patch(row._id, { pending: false, viewedAt: Date.now() });
    }
    return null;
  },
});

// Unified receipts for new clients; old clients retain the seller-only API above.
export const pendingTransactions = query({
  args: {},
  returns: v.object({ items: v.array(v.object({
    _id: v.union(v.id('saleCelebrations'), v.id('purchaseCelebrations')),
    kind: v.union(v.literal('sale'), v.literal('purchase')),
    transactionId: v.id('transactions'), vehicleTitle: v.string(),
    model3d: v.optional(v.string()), proceeds: v.number(), completedAt: v.number(),
  })), hasMore: v.boolean() }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { items: [], hasMore: false };
    const sales = await ctx.db.query('saleCelebrations').withIndex('by_seller_pending', q => q.eq('sellerId', player._id).eq('pending', true)).take(21);
    const purchases = await ctx.db.query('purchaseCelebrations').withIndex('by_buyerId_and_pending', q => q.eq('buyerId', player._id).eq('pending', true)).take(21);
    const items = [
      ...sales.map(row => ({ _id: row._id, kind: 'sale' as const, transactionId: row.transactionId, vehicleTitle: row.vehicleTitle, model3d: row.model3d, proceeds: row.proceeds, completedAt: row.completedAt })),
      ...purchases.map(row => ({ _id: row._id, kind: 'purchase' as const, transactionId: row.transactionId, vehicleTitle: row.vehicleTitle, model3d: row.model3d, proceeds: -row.price, completedAt: row.completedAt })),
    ].sort((a, b) => a.completedAt - b.completedAt || a._id.localeCompare(b._id));
    return { items: items.slice(0, 20), hasMore: items.length > 20 };
  },
});

export const acknowledgeTransactions = mutation({
  args: { ids: v.array(v.union(v.id('saleCelebrations'), v.id('purchaseCelebrations'))) },
  returns: v.null(),
  handler: async (ctx, { ids }) => {
    const player = await requirePlayer(ctx);
    if (ids.length > 20) throw new Error('Bir seferde en fazla 20 işlem onaylanabilir.');
    const rows = await Promise.all([...new Set(ids)].map(id => ctx.db.get(id)));
    if (rows.some(row => !row || ('buyerId' in row ? row.buyerId : row.sellerId) !== player._id)) throw new Error('Bu işlem sana ait değil.');
    for (const row of rows) if (row?.pending) await ctx.db.patch(row._id, { pending: false, viewedAt: Date.now() });
    return null;
  },
});

export const acknowledgePurchase = mutation({
  args: { transactionId: v.optional(v.id('transactions')), listingGameId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const transactionId = args.transactionId ?? (args.listingGameId
      ? (await ctx.db.query('transactions').withIndex('by_buyer_listing', q => q.eq('buyerId', player._id).eq('listingGameId', args.listingGameId!)).unique())?._id
      : undefined);
    if (!transactionId) return null;
    const row = await ctx.db.query('purchaseCelebrations').withIndex('by_transactionId_and_buyerId', q => q.eq('transactionId', transactionId).eq('buyerId', player._id)).unique();
    if (row?.pending) await ctx.db.patch(row._id, { pending: false, viewedAt: Date.now() });
    return null;
  },
});
