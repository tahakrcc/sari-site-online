import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { setVehicleTradeAvailability } from './vehicleAvailability';
import { notificationAllowed } from '../../shared/notificationPreferences';

type SummaryField =
  | 'unreadMessages'
  | 'awaitingOffers'
  | 'awaitingTrades'
  | 'unreadSupportThreads'
  | 'unreadNotifications';

type NotificationInput = {
  playerId: Id<'players'>;
  listingGameId?: string;
  vehicleGameId?: string;
  targetPath?: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: number;
};

const zeroSummary = (playerId: Id<'players'>, now: number) => ({
  playerId,
  unreadMessages: 0,
  awaitingOffers: 0,
  awaitingTrades: 0,
  unreadSupportThreads: 0,
  unreadNotifications: 0,
  updatedAt: now,
});

export async function adjustPlayerSummary(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  field: SummaryField,
  delta: number,
) {
  if (delta === 0) return;
  const now = Date.now();
  const row = await ctx.db.query('playerMessageCenterSummaries')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .unique();
  if (!row) {
    await ctx.db.insert('playerMessageCenterSummaries', {
      ...zeroSummary(playerId, now),
      [field]: Math.max(0, delta),
    });
    return;
  }
  await ctx.db.patch(row._id, {
    [field]: Math.max(0, row[field] + delta),
    updatedAt: now,
  });
}

export async function adjustAdminSupportSummary(ctx: MutationCtx, delta: number) {
  if (delta === 0) return;
  const now = Date.now();
  const row = await ctx.db.query('messageCenterGlobals')
    .withIndex('by_key', (q) => q.eq('key', 'admin'))
    .unique();
  if (!row) {
    await ctx.db.insert('messageCenterGlobals', {
      key: 'admin',
      unreadAdminSupportThreads: Math.max(0, delta),
      updatedAt: now,
    });
    return;
  }
  await ctx.db.patch(row._id, {
    unreadAdminSupportThreads: Math.max(0, row.unreadAdminSupportThreads + delta),
    updatedAt: now,
  });
}

export async function insertNotification(ctx: MutationCtx, input: NotificationInput) {
  const preferences = await ctx.db.query('notificationPreferences').withIndex('by_playerId', q => q.eq('playerId', input.playerId)).unique();
  if (!notificationAllowed(preferences?.values, input.type, 'inApp')) return null;
  const id = await ctx.db.insert('notifications', { ...input, counterCounted: true });
  if (!input.read) await adjustPlayerSummary(ctx, input.playerId, 'unreadNotifications', 1);
  return id;
}

export async function markNotificationCounterRead(ctx: MutationCtx, notification: Doc<'notifications'>) {
  if (notification.counterCounted && !notification.read) {
    await adjustPlayerSummary(ctx, notification.playerId, 'unreadNotifications', -1);
  }
}

export async function removeNotificationCounter(ctx: MutationCtx, notification: Doc<'notifications'>) {
  if (notification.counterCounted && !notification.read) {
    await adjustPlayerSummary(ctx, notification.playerId, 'unreadNotifications', -1);
  }
}

function offerAwaitingPlayer(offer: Pick<Doc<'offers'>, 'buyerId' | 'sellerId' | 'status' | 'paymentState'>) {
  if (offer.paymentState === 'awaiting_buyer_funds') return offer.buyerId;
  if (offer.paymentState === 'buyer_ready') return offer.sellerId as Id<'players'>;
  if (offer.status === 'pending') return offer.sellerId as Id<'players'>;
  if (offer.status === 'countered') return offer.buyerId;
  return null;
}

function tradeAwaitingPlayer(offer: Pick<Doc<'tradeOffers'>, 'proposerId' | 'recipientId' | 'status'>) {
  if (offer.status === 'pending') return offer.recipientId;
  if (offer.status === 'countered') return offer.proposerId;
  return null;
}

export async function syncOfferSummary(
  ctx: MutationCtx,
  before: Doc<'offers'>,
  after: Pick<Doc<'offers'>, 'buyerId' | 'sellerId' | 'status' | 'paymentState'>,
) {
  if (!before.summaryCounted) return;
  const previous = offerAwaitingPlayer(before);
  const next = offerAwaitingPlayer(after);
  if (previous === next) return;
  if (previous) await adjustPlayerSummary(ctx, previous, 'awaitingOffers', -1);
  if (next) await adjustPlayerSummary(ctx, next, 'awaitingOffers', 1);
}

export async function patchOfferWithSummary(
  ctx: MutationCtx,
  offer: Doc<'offers'>,
  patch: Partial<Doc<'offers'>>,
) {
  await ctx.db.patch(offer._id, patch);
  await syncOfferSummary(ctx, offer, { ...offer, ...patch });
}

export async function syncTradeSummary(
  ctx: MutationCtx,
  before: Doc<'tradeOffers'>,
  after: Pick<Doc<'tradeOffers'>, 'proposerId' | 'recipientId' | 'status'>,
) {
  if (!before.summaryCounted) return;
  const previous = tradeAwaitingPlayer(before);
  const next = tradeAwaitingPlayer(after);
  if (previous === next) return;
  if (previous) await adjustPlayerSummary(ctx, previous, 'awaitingTrades', -1);
  if (next) await adjustPlayerSummary(ctx, next, 'awaitingTrades', 1);
}

export async function patchTradeWithSummary(
  ctx: MutationCtx,
  offer: Doc<'tradeOffers'>,
  patch: Partial<Doc<'tradeOffers'>>,
) {
  await ctx.db.patch(offer._id, patch);
  await syncTradeSummary(ctx, offer, { ...offer, ...patch });
  await setVehicleTradeAvailability(ctx, offer.offeredVehicleGameId, { ...offer, ...patch });
}

export async function syncMessageThreadSummary(
  ctx: MutationCtx,
  thread: Doc<'messageThreads'>,
  nextP1Unread: number,
  nextP2Unread: number,
) {
  if (!thread.summaryCounted) return;
  const previousP1 = (thread.participant1UnreadCount ?? 0) > 0;
  const previousP2 = (thread.participant2UnreadCount ?? 0) > 0;
  const nextP1 = nextP1Unread > 0;
  const nextP2 = nextP2Unread > 0;
  if (previousP1 !== nextP1) {
    await adjustPlayerSummary(ctx, thread.participant1Id as Id<'players'>, 'unreadMessages', nextP1 ? 1 : -1);
  }
  if (previousP2 !== nextP2) {
    await adjustPlayerSummary(ctx, thread.participant2Id as Id<'players'>, 'unreadMessages', nextP2 ? 1 : -1);
  }
}

export async function syncSupportThreadSummary(
  ctx: MutationCtx,
  thread: Doc<'supportThreads'>,
  nextUnreadForAdmin: number,
  nextUnreadForPlayer: number,
) {
  if (!thread.summaryCounted) return;
  const previousAdmin = (thread.unreadForAdmin ?? 0) > 0;
  const previousPlayer = (thread.unreadForPlayer ?? 0) > 0;
  const nextAdmin = nextUnreadForAdmin > 0;
  const nextPlayer = nextUnreadForPlayer > 0;
  if (previousAdmin !== nextAdmin) await adjustAdminSupportSummary(ctx, nextAdmin ? 1 : -1);
  if (previousPlayer !== nextPlayer) {
    await adjustPlayerSummary(ctx, thread.playerId, 'unreadSupportThreads', nextPlayer ? 1 : -1);
  }
}

export async function adjustPromotionBalance(ctx: MutationCtx, playerId: Id<'players'>, delta: number) {
  if (delta === 0) return;
  const now = Date.now();
  const row = await ctx.db.query('promotionEntitlementBalances')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .unique();
  if (!row) {
    await ctx.db.insert('promotionEntitlementBalances', {
      playerId,
      availableCount: Math.max(0, delta),
      updatedAt: now,
    });
    return;
  }
  await ctx.db.patch(row._id, {
    availableCount: Math.max(0, row.availableCount + delta),
    updatedAt: now,
  });
}

export async function availablePromotionBalance(ctx: QueryCtx, playerId: Id<'players'>) {
  const row = await ctx.db.query('promotionEntitlementBalances')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .unique();
  return row?.availableCount ?? 0;
}

export const commonCounterInternals = {
  offerAwaitingPlayer,
  tradeAwaitingPlayer,
};
