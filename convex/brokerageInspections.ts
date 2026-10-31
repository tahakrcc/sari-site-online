import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference } from 'convex/server';
import { query, type MutationCtx, type QueryCtx } from './_generated/server';
import { mutation, internalMutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import { brokerageInspectionKind, brokerageInspectionReport, brokerageSessionView } from './lib/brokerageValidators';
import { assertBrokerageRevision, brokerageDeadline, publicBrokerageSession, requireOwnedBrokerageSession, validateBrokerageTruth } from './lib/brokerage';
import { reconcileBrokerageSession, searchPlayerState, validateRequestId } from './lib/brokerageSearch';
import { brokerageInspectionFee, inspectionDuration, inspectionScope, projectInspection, type InspectionKind } from './lib/brokerageInspection';
import { availableBalance } from './lib/balance';
import { currentPlayer, playerCanTrade } from './lib/players';
import { patchPlayerWithMetrics } from './lib/metrics';
import { applyXpAndPatch } from './lib/playerXp';
import { xpRewards, levelUpBonus } from './lib/leveling';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { notifyLevelUp } from './lib/trade';
import { conversationView } from './lib/brokerageNegotiation';

const inspectionView = v.object({ id: v.id('brokerageInspections'), kind: brokerageInspectionKind,
  status: v.union(v.literal('pending'), v.literal('completed'), v.literal('cancelled')), readyAt: v.number(),
  fee: v.number(), chargedFee: v.number(), failure: v.union(v.string(), v.null()), report: v.union(brokerageInspectionReport, v.null()) });
const resultView = v.object({ session: brokerageSessionView, inspection: v.union(inspectionView, v.null()), serverNow: v.number(), replayed: v.boolean() });
const finishJob = makeFunctionReference<'mutation', { inspectionId: Id<'brokerageInspections'>; attempt: number }, null>('brokerageInspections:completeScheduled') as unknown as FunctionReference<'mutation', 'internal', { inspectionId: Id<'brokerageInspections'>; attempt: number }, null>;
const findInspection = (ctx: QueryCtx | MutationCtx, sessionId: Id<'brokerageSessions'>, kind: InspectionKind) => ctx.db.query('brokerageInspections')
  .withIndex('by_sessionId_and_kind', q => q.eq('sessionId', sessionId).eq('kind', kind)).unique();
const view = (row: Doc<'brokerageInspections'>) => ({ id: row._id, kind: row.kind, status: row.status, readyAt: row.readyAt,
  fee: row.fee, chargedFee: row.chargedFee, failure: row.failure ?? null, report: row.status === 'completed' ? row.report ?? null : null });

async function secretFor(ctx: QueryCtx | MutationCtx, session: Doc<'brokerageSessions'>) {
  const secret = await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
  if (!secret || secret.playerId !== session.playerId) throw new Error('BROKERAGE_MISSING_TRUTH');
  validateBrokerageTruth(secret, session);
  return secret;
}
async function permitted(ctx: QueryCtx | MutationCtx, session: Doc<'brokerageSessions'>, kind: InspectionKind) {
  const version = await ctx.db.get(session.contentVersionId);
  if (!version?.content || version.status === 'draft') throw new Error('BROKERAGE_INVALID_CONTENT');
  if (kind !== 'comprehensive' || !version.content.inspectionPolicy || version.content.inspectionPolicy === 'allowed') return true;
  if (version.content.inspectionPolicy === 'denied') return false;
  return (await secretFor(ctx, session)).inspectionAppeal?.approved === true;
}
async function result(ctx: MutationCtx, sessionId: Id<'brokerageSessions'>, kind: InspectionKind, now: number, replayed: boolean) {
  const row = await findInspection(ctx, sessionId, kind);
  return { session: publicBrokerageSession((await ctx.db.get(sessionId))!), inspection: row ? view(row) : null, serverNow: now, replayed };
}

export const quote = query({
  args: { sessionId: v.id('brokerageSessions'), kind: brokerageInspectionKind },
  returns: v.object({ revision: v.number(), fee: v.number(), durationMs: v.number(), scope: v.string(), permitted: v.boolean(),
    refusalNote: v.union(v.string(), v.null()), refundPolicy: v.string(), feeBasis: v.string(),
    appealAvailable: v.boolean(), appealResult: v.union(v.literal('approved'), v.literal('declined'), v.null()), existing: v.union(inspectionView, v.null()) }),
  handler: async (ctx, args) => {
    const session = await requireOwnedBrokerageSession(ctx, args.sessionId);
    if (session.foundAt === undefined) throw new Error('BROKERAGE_NOT_FOUND');
    const secret = await secretFor(ctx, session), existing = await findInspection(ctx, args.sessionId, args.kind);
    const allowed = await permitted(ctx, session, args.kind);
    const policy = (await ctx.db.get(session.contentVersionId))?.content?.inspectionPolicy;
    return { revision: session.revision, fee: existing?.status === 'completed' ? 0 : brokerageInspectionFee(args.kind, session.claim.askingPrice),
      durationMs: inspectionDuration(args.kind), scope: inspectionScope(args.kind), permitted: allowed,
      feeBasis: 'Fırsat başındaki herkese açık istenen fiyatın sabit ücret bandı. Pazarlık sonucu veya gizli araç değeri ücreti değiştirmez.',
      appealAvailable: args.kind === 'comprehensive' && policy === 'soft_refusal' && !secret.inspectionAppeal && session.status === 'negotiating'
        && session.inspectionStatus === 'idle' && session.turn < session.settingsSnapshot.maxTurns - 1,
      appealResult: args.kind === 'comprehensive' && secret.inspectionAppeal ? secret.inspectionAppeal.approved ? 'approved' as const : 'declined' as const : null,
      refusalNote: allowed ? null : 'Satıcı bu incelemeye izin vermiyor. Bu ret, hasar veya pert kanıtı değildir; ücret alınmaz.',
      refundPolicy: 'Ücret yalnız rapor hazır olduğunda alınır. Sonradan araç alımından vazgeçmek tamamlanan raporun ücretini iade ettirmez.',
      existing: existing ? view(existing) : null };
  },
});

async function closePending(ctx: MutationCtx, row: Doc<'brokerageInspections'>, session: Doc<'brokerageSessions'>, reason: string, now: number) {
  await ctx.db.patch(row._id, { status: 'cancelled', failure: reason });
  await ctx.db.patch(session._id, { inspectionStatus: 'idle', revision: session.revision + 1, updatedAt: now });
}

async function finish(ctx: MutationCtx, inspectionId: Id<'brokerageInspections'>, attempt: number, now: number) {
  const row = await ctx.db.get(inspectionId);
  if (!row || row.status !== 'pending' || row.attempt !== attempt || now < row.readyAt) return;
  const session = await reconcileBrokerageSession(ctx, row.sessionId, now);
  if (!session) return;
  if (session.playerId !== row.playerId) throw new Error('BROKERAGE_INSPECTION_OWNER_MISMATCH');
  const player = await ctx.db.get(row.playerId), state = await searchPlayerState(ctx, row.playerId);
  if (!player || !playerCanTrade(player, now) || state?.activeSessionId !== session._id
    || !['negotiating', 'agreed'].includes(session.status) || now >= brokerageDeadline(session)) {
    await closePending(ctx, row, session, 'Görüşme veya hesap artık uygun değil; ücret alınmadı.', now); return;
  }
  if (availableBalance(player) < row.fee) { await closePending(ctx, row, session, 'Bakiye yetersiz; rapor oluşturulmadı ve ücret alınmadı.', now); return; }
  if (!(await permitted(ctx, session, row.kind))) { await closePending(ctx, row, session, 'İnceleme izni yok; ücret alınmadı. Ret, hasar kanıtı değildir.', now); return; }
  const secret = await secretFor(ctx, session), report = projectInspection(secret, row.kind);
  if (row.kind === 'comprehensive') {
    const xp = await applyXpAndPatch(ctx, player, [{ reason: 'inspection', label: 'Simsarlık ekspertizi', amount: xpRewards.inspection }],
      res => ({ balance: player.balance - row.fee + levelUpBonus(player.level, res.level) }));
    await recordWeeklyActivity(ctx, player, { xp: xp.xp - player.xp }, now);
    await notifyLevelUp(ctx, player._id, xp.level, levelUpBonus(player.level, xp.level));
  } else if (row.fee) await patchPlayerWithMetrics(ctx, player, { balance: player.balance - row.fee });
  const learnedFacts = new Set(session.learnedFacts ?? []);
  if (row.kind !== 'visual') learnedFacts.add('history_report');
  if (row.kind === 'comprehensive') learnedFacts.add('inspection_report');
  const content = (await ctx.db.get(session.contentVersionId))?.content;
  const node = content?.nodes.find(n => n.id === session.dialogueNodeId);
  const conversation = node && content && session.conversation && session.conversationSkills
    ? conversationView(node, session.conversationSkills, [...learnedFacts], session.conversation.expression, session.conversation.counterPrice, content.personality)
    : session.conversation;
  await ctx.db.patch(row._id, { status: 'completed', chargedFee: row.fee, report, completedAt: now, failure: undefined });
  await ctx.db.patch(session._id, { learnedFacts: [...learnedFacts], inspectionStatus: 'idle', revision: session.revision + 1,
    updatedAt: now, ...(conversation ? { conversation } : {}) });
}

export const start = mutation({
  args: { sessionId: v.id('brokerageSessions'), kind: brokerageInspectionKind, expectedRevision: v.number(),
    requestId: v.string(), quotedFee: v.number(), confirmed: v.literal(true) }, returns: resultView,
  handler: async (ctx, args) => {
    const owned = await requireOwnedBrokerageSession(ctx, args.sessionId), now = Date.now();
    validateRequestId(args.requestId);
    if (!Number.isSafeInteger(args.quotedFee) || args.quotedFee < 0 || !Number.isSafeInteger(args.expectedRevision) || args.expectedRevision < 0) throw new Error('BROKERAGE_INVALID_NUMBER');
    const requestId = `inspect_${args.requestId}`, fingerprint = JSON.stringify([args.kind, args.expectedRevision, args.quotedFee]);
    const receipt = await ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', args.sessionId).eq('requestId', requestId)).unique();
    if (receipt) {
      if (receipt.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      const row = await findInspection(ctx, args.sessionId, args.kind);
      if (row?.status === 'pending') await finish(ctx, row._id, row.attempt, now);
      return result(ctx, args.sessionId, args.kind, now, true);
    }
    const session = (await reconcileBrokerageSession(ctx, owned._id, now))!;
    const existing = await findInspection(ctx, args.sessionId, args.kind);
    // Cached reads do not reserve new operation keys or grow the audit log.
    // A key actually used to start work was checked above and cannot be reused.
    if (existing?.status === 'completed') return result(ctx, args.sessionId, args.kind, now, true);
    assertBrokerageRevision(session, args.expectedRevision);
    if (!['negotiating', 'agreed'].includes(session.status) || now >= brokerageDeadline(session)) throw new Error('BROKERAGE_INSPECTION_UNAVAILABLE');
    if (session.inspectionStatus === 'pending') throw new Error('BROKERAGE_INSPECTION_PENDING');
    const player = (await ctx.db.get(session.playerId))!, state = await searchPlayerState(ctx, session.playerId);
    if (!playerCanTrade(player, now) || state?.activeSessionId !== session._id) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
    if (!(await permitted(ctx, session, args.kind))) throw new Error('BROKERAGE_INSPECTION_REFUSED');
    await secretFor(ctx, session);
    const fee = brokerageInspectionFee(args.kind, session.claim.askingPrice);
    if (args.quotedFee !== fee) throw new Error('BROKERAGE_FEE_CHANGED');
    if (availableBalance(player) < fee) throw new Error('BROKERAGE_INSUFFICIENT_BALANCE');
    const readyAt = now + inspectionDuration(args.kind);
    if (readyAt >= brokerageDeadline(session)) throw new Error('BROKERAGE_INSUFFICIENT_TIME');
    const record = { sessionId: session._id, playerId: session.playerId, kind: args.kind, status: 'pending' as const,
      attempt: (existing?.attempt ?? 0) + 1, fee, chargedFee: 0, createdAt: now, readyAt };
    const inspectionId = existing ? existing._id : await ctx.db.insert('brokerageInspections', record);
    if (existing) await ctx.db.replace(existing._id, record);
    await ctx.db.patch(session._id, { inspectionStatus: 'pending', revision: session.revision + 1, updatedAt: now });
    await ctx.db.insert('brokerageSessionEvents', { sessionId: session._id, playerId: session.playerId, requestId, payloadFingerprint: fingerprint,
      action: 'inspection_start', fromRevision: session.revision, toRevision: session.revision + 1, resultingStatus: session.status, createdAt: now });
    if (args.kind === 'visual') await finish(ctx, inspectionId, record.attempt, now);
    else await ctx.scheduler.runAt(readyAt, finishJob, { inspectionId, attempt: record.attempt });
    return result(ctx, args.sessionId, args.kind, now, false);
  },
});

export const resume = mutation({
  args: { sessionId: v.id('brokerageSessions'), kind: brokerageInspectionKind }, returns: resultView,
  handler: async (ctx, args) => {
    await requireOwnedBrokerageSession(ctx, args.sessionId);
    const now = Date.now(), row = await findInspection(ctx, args.sessionId, args.kind);
    if (row) await finish(ctx, row._id, row.attempt, now);
    return result(ctx, args.sessionId, args.kind, now, false);
  },
});

export const reports = query({
  args: { sessionId: v.id('brokerageSessions') }, returns: v.array(inspectionView),
  handler: async (ctx, args) => {
    await requireOwnedBrokerageSession(ctx, args.sessionId);
    const rows = await Promise.all((['visual', 'records', 'comprehensive'] as const).map(kind => findInspection(ctx, args.sessionId, kind)));
    return rows.flatMap(row => row ? [view(row)] : []);
  },
});

// Purchase-time reports remain private to their purchaser while they own the car.
// Never reconstruct a missing report from the hidden vehicle condition.
export const vehicleReports = query({
  args: { vehicleGameId: v.string() }, returns: v.array(inspectionView),
  handler: async (ctx, { vehicleGameId }) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id || vehicle.deletionArchiveState) return [];
    const purchase = await ctx.db.query('brokeragePurchases').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', vehicleGameId)).unique();
    if (!purchase || purchase.playerId !== player._id) return [];
    const rows = await Promise.all((['visual', 'records', 'comprehensive'] as const).map(kind => findInspection(ctx, purchase.sessionId, kind)));
    return rows.flatMap(row => row?.playerId === player._id && row.status === 'completed' && row.report ? [view(row)] : []);
  },
});

export const completeScheduled = internalMutation({
  args: { inspectionId: v.id('brokerageInspections'), attempt: v.number() }, returns: v.null(),
  handler: async (ctx, args) => { await finish(ctx, args.inspectionId, args.attempt, Date.now()); return null; },
});
