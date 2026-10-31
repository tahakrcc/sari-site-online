import { mutation } from './functions';
import { Presence } from '@convex-dev/presence';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { query } from './_generated/server';
import { requirePlayer, currentPlayer } from './lib/players';

const presence = new Presence(components.presence);

export const heartbeat = mutation({
  args: { roomId: v.string(), userId: v.string(), sessionId: v.string(), interval: v.number() },
  returns: v.object({ roomToken: v.string(), sessionToken: v.string() }),
  handler: async (ctx, { roomId, userId, sessionId, interval }) => {
    const player = await requirePlayer(ctx);
    const auctionId = ctx.db.normalizeId('auctions', roomId);
    const auction = auctionId ? await ctx.db.get(auctionId) : null;
    if (!auction || userId !== String(player._id) || interval < 5_000 || interval > 30_000) throw new Error('Geçersiz açık artırma oturumu.');
    const member = await ctx.db.query('auctionParticipants').withIndex('by_auction_player', q => q.eq('auctionId', auctionId!).eq('playerId', player._id)).unique();
    if (!member) throw new Error('Önce açık artırmaya katılmalısın.');
    return presence.heartbeat(ctx, roomId, userId, sessionId, interval);
  },
});

export const list = query({
  args: { roomToken: v.string() },
  returns: v.array(v.object({ userId: v.string(), online: v.boolean(), lastDisconnected: v.number(), data: v.optional(v.any()) })),
  handler: async (ctx, { roomToken }) => {
    if (!await currentPlayer(ctx)) return [];
    return presence.list(ctx, roomToken);
  },
});

export const onlineAuction = query({
  args: { auctionId: v.id('auctions') },
  returns: v.object({ count: v.number(), ids: v.array(v.string()) }),
  handler: async (ctx, { auctionId }) => {
    if (!await currentPlayer(ctx) || !await ctx.db.get(auctionId)) return { count: 0, ids: [] as string[] };
    const users = await presence.listRoom(ctx, String(auctionId), true, 104);
    return { count: users.length, ids: users.map(user => user.userId) };
  },
});

export const disconnect = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => presence.disconnect(ctx, sessionToken),
});
