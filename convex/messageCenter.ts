import { v } from 'convex/values';
import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { isAdminRole } from '../shared/roles';

export const summary = query({
  args: {},
  returns: v.object({
    unreadMessages: v.number(),
    awaitingOffers: v.number(),
    awaitingTrades: v.number(),
    unreadSupportThreads: v.number(),
    total: v.number(),
  }),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) {
      return { unreadMessages: 0, awaitingOffers: 0, awaitingTrades: 0, unreadSupportThreads: 0, total: 0 };
    }
    const [row, adminRow] = await Promise.all([
      ctx.db.query('playerMessageCenterSummaries')
        .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
        .unique(),
      isAdminRole(player.role)
        ? ctx.db.query('messageCenterGlobals').withIndex('by_key', (q) => q.eq('key', 'admin')).unique()
        : null,
    ]);
    const unreadMessages = row?.unreadMessages ?? 0;
    const awaitingOffers = row?.awaitingOffers ?? 0;
    const awaitingTrades = row?.awaitingTrades ?? 0;
    const unreadSupportThreads = isAdminRole(player.role)
      ? adminRow?.unreadAdminSupportThreads ?? 0
      : row?.unreadSupportThreads ?? 0;
    return {
      unreadMessages,
      awaitingOffers,
      awaitingTrades,
      unreadSupportThreads,
      total: unreadMessages + awaitingOffers + awaitingTrades + unreadSupportThreads,
    };
  },
});
