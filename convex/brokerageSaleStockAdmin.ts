import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference } from 'convex/server';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requireAdmin, recordAdminAction } from './lib/admin';

const status = v.union(v.literal('pending'), v.literal('blocked'), v.literal('listed'), v.literal('scrapped'));
const stockView = v.object({ id: v.id('brokerageSystemStock'), vehicleGameId: v.string(),
  status, eligibleAt: v.number(), updatedAt: v.number(), listingGameId: v.union(v.string(), v.null()) });
const publishDue = makeFunctionReference<'mutation', { stockId?: import('./_generated/dataModel').Id<'brokerageSystemStock'> }, number>(
  'brokerageSaleStock:publishDue') as unknown as FunctionReference<'mutation', 'internal',
    { stockId?: import('./_generated/dataModel').Id<'brokerageSystemStock'> }, number>;

async function adminAccess(ctx: Parameters<typeof requireAdmin>[0]) {
  const admin = await requireAdmin(ctx);
  if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
  return admin;
}

export const list = query({
  args: { status, limit: v.optional(v.number()) }, returns: v.array(stockView),
  handler: async (ctx, args) => {
    await adminAccess(ctx);
    const limit = args.limit ?? 30;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error('BROKERAGE_INVALID_LIMIT');
    const rows = await ctx.db.query('brokerageSystemStock')
      .withIndex('by_status_and_eligibleAt', q => q.eq('status', args.status)).order('asc').take(limit);
    return rows.map(row => ({ id: row._id, vehicleGameId: row.vehicleGameId,
      status: row.status, eligibleAt: row.eligibleAt, updatedAt: row.updatedAt,
      listingGameId: row.listingGameId ?? null }));
  },
});

export const manage = mutation({
  args: { id: v.id('brokerageSystemStock'), action: v.union(
    v.literal('publish'), v.literal('defer'), v.literal('block'), v.literal('unblock')),
    deferHours: v.optional(v.number()) },
  returns: v.object({ status, eligibleAt: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const stock = await ctx.db.get(args.id);
    if (!stock) throw new Error('BROKERAGE_STOCK_NOT_FOUND');
    if (stock.status === 'listed' || stock.status === 'scrapped') throw new Error('BROKERAGE_STOCK_FINAL');
    const now = Date.now();
    let nextStatus: 'pending' | 'blocked' = stock.status;
    let eligibleAt = stock.eligibleAt;
    if (args.action === 'defer') {
      if (stock.status !== 'pending' || !Number.isSafeInteger(args.deferHours)
        || args.deferHours! < 1 || args.deferHours! > 720) throw new Error('BROKERAGE_INVALID_STOCK_ACTION');
      eligibleAt = now + args.deferHours! * 60 * 60 * 1000;
    } else if (args.action === 'block') {
      nextStatus = 'blocked';
    } else if (args.action === 'unblock') {
      if (stock.status !== 'blocked') throw new Error('BROKERAGE_INVALID_STOCK_ACTION');
      nextStatus = 'pending';
      eligibleAt = Math.max(stock.eligibleAt, now);
    } else {
      if (stock.status !== 'pending') throw new Error('BROKERAGE_INVALID_STOCK_ACTION');
      eligibleAt = now;
    }
    await ctx.db.patch(stock._id, { status: nextStatus, eligibleAt, updatedAt: now });
    await recordAdminAction(ctx, admin, { action: `brokerage_stock_${args.action}`,
      detail: `${stock.vehicleGameId} ${stock._id}` });
    if (args.action === 'publish') await ctx.scheduler.runAfter(0, publishDue, { stockId: stock._id });
    return { status: nextStatus, eligibleAt };
  },
});
