import { v } from 'convex/values';
import { internalMutation } from './functions';
import { notify } from './lib/notify';
import { playerCanTrade } from './lib/players';

export const deliver = internalMutation({
  args: { id: v.id('brokerageNotificationOutbox') }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.status !== 'pending') return null;
    const session = await ctx.db.get(row.sessionId), player = await ctx.db.get(row.playerId), now = Date.now();
    const state = await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', row.playerId)).unique();
    if (!session || session.playerId !== row.playerId || session.status !== 'found' || now >= session.opportunityExpiresAt
      || state?.activeSessionId !== row.sessionId || !player || player.accountStatus === 'deletion_pending' || !playerCanTrade(player, now)) {
      await ctx.db.patch(row._id, { status: 'skipped', deliveredAt: now }); return null;
    }
    await notify(ctx, { playerId: player._id, type: 'brokerage_found', title: 'Bir satıcı bulundu',
      message: 'Aradığın araç için bir satıcı seni bekliyor. Fırsat sona ermeden Simsarlık bölümüne göz at.',
      data: { url: `/brokerage?sessionId=${session._id}`, brokerageSessionId: session._id }, now });
    await ctx.db.patch(row._id, { status: 'sent', deliveredAt: now });
    return null;
  },
});
