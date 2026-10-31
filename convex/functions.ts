// All app mutations use this entrypoint so account deletion, admin repair and
// scheduled jobs update history indexes just like normal marketplace actions.
import { customCtx, customMutation } from 'convex-helpers/server/customFunctions';
import { Triggers } from 'convex-helpers/server/triggers';
import { mutation as rawMutation, internalMutation as rawInternalMutation } from './_generated/server';
import type { DataModel } from './_generated/dataModel';
import { syncDuelGarage } from './lib/duelGarage';
import { syncGalleryHistory } from './lib/galleryHistory';
import { syncGalleryPlacement } from './lib/galleryPlacement';
import { internal } from './_generated/api';

const triggers = new Triggers<DataModel>();
triggers.register('vehicles', (ctx, change) => syncGalleryPlacement(ctx, change.oldDoc, change.newDoc));
triggers.register('vehicles', (ctx, change) => syncDuelGarage(ctx, change.oldDoc, change.newDoc));
triggers.register('transactions', (ctx, change) => syncGalleryHistory(ctx, 'transactions', change.oldDoc, change.newDoc));
triggers.register('transactions', async (ctx, change) => {
  const transaction = change.newDoc;
  if (change.oldDoc || !transaction || transaction.buyerType !== 'player'
    || ['scrap', 'quick_sale', 'admin_grant'].includes(transaction.source)) return;
  const buyerId = ctx.db.normalizeId('players', transaction.buyerId);
  if (!buyerId) return;
  const buyer = await ctx.db.get(buyerId);
  if (buyer?.username !== 'admin_tk' || buyer.role !== 'owner') return;
  await ctx.scheduler.runAfter(0, internal.adminGarageMarketMove.transferPurchased, { transactionId: transaction._id });
});
triggers.register('offers', (ctx, change) => syncGalleryHistory(ctx, 'offers', change.oldDoc, change.newDoc));
triggers.register('galleryDeals', (ctx, change) => syncGalleryHistory(ctx, 'galleryDeals', change.oldDoc, change.newDoc));

export const mutation = customMutation(rawMutation, customCtx(triggers.wrapDB));
export const internalMutation = customMutation(rawInternalMutation, customCtx(triggers.wrapDB));

export const withHistoryTriggers = triggers.wrapDB;
