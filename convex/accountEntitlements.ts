import { v } from 'convex/values';
import { internalQuery } from './_generated/server';
import { internalMutation } from './functions';

const playerId = 'qn70gm57vzacfc0rhwmxs05kz98d0bdv';

export const inspectTunahan = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({ id: v.id('players'), username: v.string(), unlimitedMoney: v.boolean(), unlimitedGarage: v.boolean(), unlimitedPromotions: v.boolean() })),
  handler: async (ctx) => {
    const player = await ctx.db.query('players').withIndex('by_username', q => q.eq('username', 'tunahan')).unique();
    if (!player || player._id !== playerId) return null;
    return { id: player._id, username: player.username, unlimitedMoney: player.unlimitedMoney === true, unlimitedGarage: player.unlimitedGarage === true, unlimitedPromotions: player.unlimitedPromotions === true };
  },
});

export const enableTunahan = internalMutation({
  args: {},
  returns: v.object({ id: v.id('players'), unlimitedMoney: v.boolean(), unlimitedGarage: v.boolean(), unlimitedPromotions: v.boolean() }),
  handler: async (ctx) => {
    const player = await ctx.db.query('players').withIndex('by_username', q => q.eq('username', 'tunahan')).unique();
    if (!player || player._id !== playerId || player.role !== 'player') throw new Error('Hedef hesap doğrulanamadı.');
    await ctx.db.patch('players', player._id, { unlimitedMoney: true, unlimitedGarage: true, unlimitedPromotions: true });
    return { id: player._id, unlimitedMoney: true, unlimitedGarage: true, unlimitedPromotions: true };
  },
});
