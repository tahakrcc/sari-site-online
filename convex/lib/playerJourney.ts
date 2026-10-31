import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
const purchaseDay = (at: number) => new Date(at + 3 * 60 * 60_000).toISOString().slice(0, 10);

async function addDaily(ctx: MutationCtx, day: string, field: 'firstPurchases' | 'firstListings' | 'nextDayReturns') {
  const row = await ctx.db.query('journeyDaily').withIndex('by_day', q => q.eq('day', day)).unique();
  if (row) await ctx.db.patch(row._id, { [field]: row[field] + 1 });
  else await ctx.db.insert('journeyDaily', {
    day, firstPurchases: field === 'firstPurchases' ? 1 : 0,
    firstListings: field === 'firstListings' ? 1 : 0,
    nextDayReturns: field === 'nextDayReturns' ? 1 : 0,
  });
}

export async function recordFirstPurchase(ctx: MutationCtx, playerId: Id<'players'>, transactionId: Id<'transactions'>, at: number) {
  const existing = await ctx.db.query('playerJourney').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
  if (existing) return;
  const first = await ctx.db.query('transactions').withIndex('by_buyer_completedAt', q => q.eq('buyerId', playerId)).order('asc').first();
  if (first?._id !== transactionId) return;
  const day = purchaseDay(at);
  await ctx.db.insert('playerJourney', { playerId, firstPurchaseAt: at, firstPurchaseDay: day });
  await addDaily(ctx, day, 'firstPurchases');
}

export async function recordFirstListingAfterPurchase(ctx: MutationCtx, playerId: Id<'players'>, at: number) {
  const row = await ctx.db.query('playerJourney').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
  if (!row || row.firstListingAt || at < row.firstPurchaseAt) return;
  await ctx.db.patch(row._id, { firstListingAt: at });
  await addDaily(ctx, row.firstPurchaseDay, 'firstListings');
}

export async function recordNextDayReturn(ctx: MutationCtx, playerId: Id<'players'>, at: number) {
  const row = await ctx.db.query('playerJourney').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
  if (!row || row.nextDayReturnAt) return;
  const currentDay = purchaseDay(at);
  const nextDay = purchaseDay(row.firstPurchaseAt + 24 * 60 * 60_000);
  if (currentDay !== nextDay) return;
  await ctx.db.patch(row._id, { nextDayReturnAt: at });
  await addDaily(ctx, row.firstPurchaseDay, 'nextDayReturns');
}
