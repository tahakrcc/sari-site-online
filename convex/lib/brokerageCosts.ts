import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';

export async function recordBrokerageRepair(ctx: MutationCtx, vehicleGameId: string, playerId: Id<'players'>, cost: number) {
  const row = await ctx.db.query('brokeragePurchases').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', vehicleGameId)).unique();
  if (row && row.playerId === playerId && !row.saleTransactionId) await ctx.db.patch(row._id, { repairCosts: row.repairCosts + cost });
}

export async function recordBrokerageInspection(ctx: MutationCtx, vehicleGameId: string, playerId: Id<'players'>, fee: number) {
  const row = await ctx.db.query('brokeragePurchases').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', vehicleGameId)).unique();
  if (row && row.playerId === playerId && !row.saleTransactionId) await ctx.db.patch(row._id, { inspectionFees: row.inspectionFees + fee });
}

export async function recordBrokerageResale(ctx: MutationCtx, transaction: Omit<Doc<'transactions'>, '_id' | '_creationTime'>, id: Id<'transactions'>) {
  const row = await ctx.db.query('brokeragePurchases').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', transaction.vehicleGameId)).unique();
  if (!row || row.saleTransactionId || transaction.sellerType !== 'player' || transaction.sellerId !== row.playerId) return;
  // Missing legacy accounting must stay unknown, never fabricate a realized profit.
  const accounting = transaction.sellerAccounting;
  await ctx.db.patch(row._id, { saleTransactionId: id, ...(accounting ? { saleFees: accounting.saleFees, proceeds: accounting.proceeds,
    netProfit: accounting.proceeds - row.price - row.inspectionFees - row.repairCosts } : {}) });
}
