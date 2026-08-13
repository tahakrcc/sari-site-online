import { query } from './_generated/server';
import { gameDayKey } from './lib/gameTime';
import { currentPlayer } from './lib/players';

export const mineToday = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { usedToday: false };
    const now = Date.now();
    const promotions = await ctx.db
      .query('promotions')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .collect();
    const active = promotions.find((promotion) => promotion.expiresAt > now);
    return {
      usedToday: promotions.some((promotion) => promotion.dayKey === gameDayKey(now)),
      activeListingGameId: active?.listingGameId,
      expiresAt: active?.expiresAt,
    };
  },
});
