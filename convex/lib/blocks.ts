import { Id } from '../_generated/dataModel';
import { MutationCtx, QueryCtx } from '../_generated/server';

type DatabaseCtx = Pick<QueryCtx | MutationCtx, 'db'>;

export async function blockedPlayerIds(ctx: DatabaseCtx, playerId: Id<'players'>) {
  const [blockedByPlayer, blockedPlayer] = await Promise.all([
    ctx.db.query('playerBlocks').withIndex('by_blocker', (q) => q.eq('blockerId', playerId)).collect(),
    ctx.db.query('playerBlocks').withIndex('by_blocked', (q) => q.eq('blockedId', playerId)).collect(),
  ]);
  return new Set<string>([
    ...blockedByPlayer.map((block) => block.blockedId as string),
    ...blockedPlayer.map((block) => block.blockerId as string),
  ]);
}

export async function assertPlayersCanInteract(ctx: DatabaseCtx, firstId: Id<'players'>, secondId: Id<'players'>) {
  const [firstBlockedSecond, secondBlockedFirst] = await Promise.all([
    ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', firstId).eq('blockedId', secondId)).unique(),
    ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', secondId).eq('blockedId', firstId)).unique(),
  ]);
  if (firstBlockedSecond || secondBlockedFirst) throw new Error('Engellenen oyuncular bu işlemi yapamaz.');
}
