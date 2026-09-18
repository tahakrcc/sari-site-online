import { Id } from '../_generated/dataModel';
import { MutationCtx, QueryCtx } from '../_generated/server';

type DatabaseCtx = Pick<QueryCtx | MutationCtx, 'db'>;

export async function blockedPlayerIds(
  ctx: DatabaseCtx,
  playerId: Id<'players'>,
  candidateIds: Iterable<string>,
) {
  const candidates = [...new Set(candidateIds)].filter((candidateId) => candidateId !== playerId);
  const relations = await Promise.all(candidates.map(async (candidateId) => {
    const candidate = candidateId as Id<'players'>;
    const [outgoing, incoming] = await Promise.all([
      ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', playerId).eq('blockedId', candidate)).unique(),
      ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', candidate).eq('blockedId', playerId)).unique(),
    ]);
    return outgoing || incoming ? candidateId : null;
  }));
  return new Set<string>(relations.filter((candidateId): candidateId is string => candidateId !== null));
}

export async function arePlayersBlocked(ctx: DatabaseCtx, firstId: Id<'players'>, secondId: Id<'players'>) {
  const blocked = await blockedPlayerIds(ctx, firstId, [secondId]);
  return blocked.has(secondId);
}

export async function assertPlayersCanInteract(ctx: DatabaseCtx, firstId: Id<'players'>, secondId: Id<'players'>) {
  if (await arePlayersBlocked(ctx, firstId, secondId)) throw new Error('Engellenen oyuncular bu işlemi yapamaz.');
}
