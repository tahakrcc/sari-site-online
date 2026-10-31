import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import type { Doc } from './_generated/dataModel';
import { requireBrokeragePlayer } from './lib/brokerage';
import { validateRequestId, searchPlayerState } from './lib/brokerageSearch';
import { brokerageInspectionFee } from './lib/brokerageInspection';
import { inspectSaleClaim } from './lib/brokerageSaleInspection';
import { availableBalance } from './lib/balance';
import { playerCanTrade } from './lib/players';
import { patchPlayerWithMetrics } from './lib/metrics';

const reportView = v.object({ id: v.id('brokerageSaleSelfReports'), fee: v.number(),
  claimRevision: v.number(), observed: v.array(v.string()),
  contradictions: v.array(v.string()), unresolved: v.array(v.string()),
  createdAt: v.number() });

function publicReport(row: Doc<'brokerageSaleSelfReports'>) {
  return { id: row._id, fee: row.fee, claimRevision: row.claimRevision,
    observed: row.observed, contradictions: row.contradictions,
    unresolved: row.unresolved, createdAt: row.createdAt };
}

export const quote = query({
  args: { sessionId: v.id('brokerageSaleSessions') },
  returns: v.object({ sessionRevision: v.number(), fee: v.number(),
    available: v.boolean(), report: v.union(reportView, v.null()) }),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const existing = await ctx.db.query('brokerageSaleSelfReports')
      .withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
    const declaration = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', session._id))
      .order('desc').first();
    const priceStarted = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', session._id)).first();
    return { sessionRevision: session.revision,
      fee: existing ? 0 : brokerageInspectionFee('comprehensive', session.askingPrice),
      available: session.status === 'negotiating' && !priceStarted && Boolean(declaration)
        && session.vehicleSnapshot.conditionKnown === true,
      report: existing ? publicReport(existing) : null };
  },
});

export const prepare = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    requestId: v.string(), quotedFee: v.number(), confirmed: v.literal(true) },
  returns: v.object({ report: reportView, sessionRevision: v.number(), replayed: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    if (!Number.isSafeInteger(args.expectedRevision) || args.expectedRevision < 0
      || !Number.isSafeInteger(args.quotedFee) || args.quotedFee < 0)
      throw new Error('BROKERAGE_INVALID_NUMBER');
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const fingerprint = JSON.stringify([args.expectedRevision, args.quotedFee]);
    const existing = await ctx.db.query('brokerageSaleSelfReports')
      .withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
    if (existing) {
      if (existing.requestId !== args.requestId || existing.payloadFingerprint !== fingerprint)
        throw new Error('BROKERAGE_REPORT_ALREADY_COMPLETED');
      return { report: publicReport(existing), sessionRevision: session.revision, replayed: true };
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    if (session.status !== 'negotiating' || now >= session.conversationExpiresAt)
      throw new Error('BROKERAGE_REPORT_UNAVAILABLE');
    const priceStarted = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', session._id)).first();
    if (priceStarted) throw new Error('BROKERAGE_SALE_PRICE_STARTED');
    const state = await searchPlayerState(ctx, player._id);
    if (!playerCanTrade(player, now) || state?.activeSaleSessionId !== session._id)
      throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', session.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== session._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const pendingInspection = await ctx.db.query('brokerageSaleInspections')
      .withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
    if (pendingInspection?.status === 'requested') throw new Error('BROKERAGE_INSPECTION_DECISION_REQUIRED');
    if (session.vehicleSnapshot.conditionKnown !== true) throw new Error('BROKERAGE_REPORT_UNAVAILABLE');
    const declaration = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', session._id))
      .order('desc').first();
    if (!declaration) throw new Error('BROKERAGE_SALE_DECLARATION_REQUIRED');
    const fee = brokerageInspectionFee('comprehensive', session.askingPrice);
    if (args.quotedFee !== fee) throw new Error('BROKERAGE_FEE_CHANGED');
    if (availableBalance(player) < fee) throw new Error('BROKERAGE_INSUFFICIENT_BALANCE');
    // Compute the report before charging. A failed projection aborts the transaction.
    const result = inspectSaleClaim('comprehensive', declaration.claim, session.vehicleSnapshot);
    const reportId = await ctx.db.insert('brokerageSaleSelfReports', {
      playerId: player._id, sessionId: session._id, requestId: args.requestId,
      payloadFingerprint: fingerprint, claimRevision: declaration.claimRevision,
      fee, observed: [...result.observed], contradictions: [...result.contradictions],
      unresolved: [...result.unresolved], createdAt: now });
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance - fee });
    await ctx.db.patch(session._id, { revision: session.revision + 1, updatedAt: now });
    return { report: publicReport((await ctx.db.get(reportId))!),
      sessionRevision: session.revision + 1, replayed: false };
  },
});
