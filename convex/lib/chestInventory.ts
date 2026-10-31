import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

export const CHEST_INVENTORY_CAPACITY = 3;
export const CHEST_INVENTORY_FULL = 'Sandık envanteriniz dolu.';

export async function assertChestInventorySpace(ctx: MutationCtx, playerId: Id<'players'>, incoming = 1) {
  const chests = await ctx.db.query('battlePassChestInventory')
    .withIndex('by_player_openedAt', q => q.eq('playerId', playerId).eq('openedAt', undefined))
    .take(CHEST_INVENTORY_CAPACITY + 1);
  if (chests.length + incoming > CHEST_INVENTORY_CAPACITY) throw new Error(CHEST_INVENTORY_FULL);
}
