import { makeFunctionReference, type FunctionReference } from 'convex/server';
import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
const deliverJob = makeFunctionReference<'mutation', { id: Id<'brokerageNotificationOutbox'> }, null>('brokerageNotifications:deliver') as unknown as FunctionReference<'mutation', 'internal', { id: Id<'brokerageNotificationOutbox'> }, null>;

export async function enqueueBrokerageFound(ctx: MutationCtx, sessionId: Id<'brokerageSessions'>, playerId: Id<'players'>, now: number) {
  const prior = await ctx.db.query('brokerageNotificationOutbox').withIndex('by_sessionId', q => q.eq('sessionId', sessionId)).unique();
  if (prior) return;
  const id = await ctx.db.insert('brokerageNotificationOutbox', { sessionId, playerId, status: 'pending', createdAt: now });
  await ctx.scheduler.runAfter(0, deliverJob, { id });
}
