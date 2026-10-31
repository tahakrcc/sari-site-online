import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference } from 'convex/server';
import { query } from './_generated/server';
import { mutation, internalMutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { assertPlayerCanTrade } from './lib/players';
import { INITIAL_BROKERAGE_SKILLS } from './lib/brokerage';
import { brokerageVisualKey } from './lib/brokerageValidators';
import { brokerageCompletionAllowed, brokerageDay, brokerageRemaining } from './lib/brokerageDailyLimits';
import { requireBrokeragePlayer } from './lib/brokerage';
import { reconcileBrokerageSession, searchControl, searchPlayerState, validateRequestId, validatedSearchConfiguration } from './lib/brokerageSearch';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { PERSONALITY_VISUAL_KEY } from './lib/brokerageNegotiation';
import { checkRateLimit } from './lib/rateLimit';
import { isBrokerageTerminal } from './lib/brokerage';
import { marketFee, paySeller } from './lib/trade';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { insertTransactionWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';
import { assessBrokerageSaleClaim, brokerageSaleClaim, validateBrokerageSaleClaim } from './lib/brokerageSaleClaims';
import { saleBuyerResponse, saleOpening, salePlayerText, saleTopicHasUnknown,
  saleTopicQuestion, saleOpeningOfferText, saleCounterText, saleOfferAcceptedText } from './lib/brokerageSaleDialogue';
import { buyerAcceptsInspectionAppeal, buyerInspectionChoice, inspectSaleClaim, inspectedTopicAssessment } from './lib/brokerageSaleInspection';
import { evaluateSaleCounter, salePriceBounds } from './lib/brokerageSalePricing';
import { saleStockConditionEligible } from './lib/brokerageSaleStockRules';

const saleStatus = v.union(v.literal('traveling'), v.literal('ready'), v.literal('negotiating'),
  v.literal('agreed'), v.literal('sold'), v.literal('cancelled'), v.literal('buyer_left'),
  v.literal('expired'), v.literal('technical_error'));
const vehicleSnapshot = v.object({ brand: v.string(), model: v.string(), trim: v.string(), year: v.number(),
  mileage: v.number(), marketValue: v.number(), acquisitionPrice: v.union(v.number(), v.null()),
  damageClass: v.union(v.literal('none'), v.literal('light'), v.literal('medium'), v.literal('heavy'), v.literal('total_loss'), v.null()),
  paintedParts: v.array(v.string()), replacedParts: v.array(v.string()), damagedParts: v.array(v.string()),
  structuralCondition: v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged'), v.null()),
  airbagStatus: v.union(v.string(), v.null()), enginePercent: v.union(v.number(), v.null()),
  transmissionPercent: v.union(v.number(), v.null()), drivability: v.union(v.literal('drivable'),
    v.literal('requires_repair'), v.literal('scrap'), v.null()), conditionKnown: v.optional(v.boolean()) });
const saleView = v.object({ id: v.id('brokerageSaleSessions'), status: saleStatus, revision: v.number(),
  vehicleGameId: v.string(), vehicle: vehicleSnapshot, npcName: v.string(), npcVisualKey: brokerageVisualKey,
  locationName: v.string(), askingPrice: v.number(), acceptedPrice: v.union(v.number(), v.null()),
  createdAt: v.number(), travelReadyAt: v.number(), conversationExpiresAt: v.number() });
const saleResult = v.object({ session: saleView, serverNow: v.number(), replayed: v.boolean() });
const receiptView = v.object({ transactionId: v.id('transactions'), vehicleGameId: v.string(),
  price: v.number(), fee: v.number(), proceeds: v.number(), day: v.string() });
const completionResult = v.object({ receipt: receiptView, replayed: v.boolean() });
const declarationView = v.object({ sessionId: v.id('brokerageSaleSessions'),
  claimRevision: v.number(), sessionRevision: v.number(), claim: brokerageSaleClaim,
  createdAt: v.number() });
const saleTopic = v.union(v.literal('opening'), v.literal('mileage'), v.literal('body'),
  v.literal('damage'), v.literal('mechanical'), v.literal('evidence'));
const saleReply = v.union(v.literal('honest'), v.literal('selective'), v.literal('deny'), v.literal('show_record'));
const saleTurnView = v.object({ turn: v.number(), topic: saleTopic, reply: saleReply,
  playerText: v.string(), buyerText: v.string(), expression: v.union(v.literal('neutral'),
    v.literal('pleased'), v.literal('skeptical'), v.literal('angry'), v.literal('deal-ready')),
  trust: v.number(), patience: v.number(), buyerLeaves: v.boolean(), createdAt: v.number() });
const inspectionStatus = v.union(v.literal('requested'), v.literal('completed'),
  v.literal('waived'), v.literal('declined'));
const inspectionView = v.object({ kind: v.union(v.literal('visual'), v.literal('records'),
  v.literal('comprehensive')), status: inspectionStatus, appealTried: v.boolean(),
  observed: v.array(v.string()), contradictions: v.array(v.string()),
  unresolved: v.array(v.string()), fee: v.number(), sessionRevision: v.number() });
const priceView = v.object({ round: v.number(), action: v.union(v.literal('open'), v.literal('counter'), v.literal('accept')),
  sellerPrice: v.union(v.number(), v.null()), buyerPrice: v.number(), patience: v.number(),
  outcome: v.union(v.literal('open'), v.literal('countered'), v.literal('agreed'), v.literal('buyer_left')),
  buyerText: v.string(), createdAt: v.number() });
const SALE_MAX_TURNS = 12;
const terminal = new Set(['sold', 'cancelled', 'buyer_left', 'expired', 'technical_error']);
const reconcileJob = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSaleSessions'> }, null>(
  'brokerageSales:reconcileScheduled') as unknown as FunctionReference<'mutation', 'internal', { sessionId: Id<'brokerageSaleSessions'> }, null>;

function publicSale(row: Doc<'brokerageSaleSessions'>) {
  return { id: row._id, status: row.status, revision: row.revision, vehicleGameId: row.vehicleGameId,
    vehicle: row.vehicleSnapshot, npcName: row.npcName, npcVisualKey: row.npcVisualKey,
    locationName: row.locationName, askingPrice: row.askingPrice, acceptedPrice: row.acceptedPrice ?? null,
    createdAt: row.createdAt, travelReadyAt: row.travelReadyAt, conversationExpiresAt: row.conversationExpiresAt };
}

function publicReceipt(row: Doc<'brokerageSaleReceipts'>) {
  return { transactionId: row.transactionId, vehicleGameId: row.vehicleGameId,
    price: row.price, fee: row.fee, proceeds: row.proceeds, day: row.day };
}

function publicDeclaration(row: Doc<'brokerageSaleDeclarations'>, sessionRevision: number) {
  return { sessionId: row.sessionId, claimRevision: row.claimRevision,
    sessionRevision, claim: row.claim, createdAt: row.createdAt };
}

function publicSaleTurn(row: Doc<'brokerageSaleTurns'>) {
  return { turn: row.turn, topic: row.topic, reply: row.reply,
    playerText: row.playerText, buyerText: row.buyerText, expression: row.expression,
    trust: row.trust, patience: row.patience, buyerLeaves: row.buyerLeaves, createdAt: row.createdAt };
}

function publicInspection(row: Doc<'brokerageSaleInspections'>, sessionRevision: number) {
  return { kind: row.kind, status: row.status, appealTried: row.appealTried,
    observed: row.observed, contradictions: row.contradictions,
    unresolved: row.unresolved, fee: row.fee, sessionRevision };
}

function publicPrice(row: Doc<'brokerageSaleOffers'>) {
  return { round: row.round, action: row.action, sellerPrice: row.sellerPrice ?? null,
    buyerPrice: row.buyerPrice, patience: row.patience, outcome: row.outcome,
    buyerText: row.buyerText, createdAt: row.createdAt };
}

async function releaseSale(ctx: MutationCtx, row: Doc<'brokerageSaleSessions'>, status: 'cancelled' | 'expired' | 'buyer_left', now: number, requestId?: string) {
  const lock = await ctx.db.query('brokerageSaleLocks')
    .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', row.vehicleGameId)).unique();
  if (lock?.sessionId === row._id && lock.active) await ctx.db.patch(lock._id, { active: false, updatedAt: now });
  const state = await searchPlayerState(ctx, row.playerId);
  if (state?.activeSaleSessionId === row._id) await ctx.db.patch(state._id, { activeSaleSessionId: undefined, updatedAt: now });
  await ctx.db.patch(row._id, { status, revision: row.revision + 1, closedAt: now,
    updatedAt: now, ...(requestId ? { closeRequestId: requestId } : {}) });
  return (await ctx.db.get(row._id))!;
}

async function reconcile(ctx: MutationCtx, row: Doc<'brokerageSaleSessions'>, now: number) {
  if (terminal.has(row.status)) return row;
  if (now >= row.conversationExpiresAt) return releaseSale(ctx, row, 'expired', now);
  if (row.status === 'traveling' && now >= row.travelReadyAt) {
    await ctx.db.patch(row._id, { status: 'ready', revision: row.revision + 1, updatedAt: now });
    return (await ctx.db.get(row._id))!;
  }
  return row;
}

export const current = query({
  args: {}, returns: v.union(saleView, v.null()),
  handler: async ctx => {
    const player = await requireBrokeragePlayer(ctx);
    const state = await searchPlayerState(ctx, player._id);
    const sale = state?.activeSaleSessionId ? await ctx.db.get(state.activeSaleSessionId) : null;
    return sale?.playerId === player._id && !terminal.has(sale.status) ? publicSale(sale) : null;
  },
});

export const lastClosed = query({
  args: {}, returns: v.union(saleView, v.null()),
  handler: async ctx => {
    const player = await requireBrokeragePlayer(ctx);
    const sale = await ctx.db.query('brokerageSaleSessions')
      .withIndex('by_playerId_and_createdAt', q => q.eq('playerId', player._id))
      .order('desc').first();
    return sale && terminal.has(sale.status) ? publicSale(sale) : null;
  },
});

export const availability = query({
  args: {},
  returns: v.object({ enabled: v.boolean(), paused: v.boolean(), dailyLimit: v.number(),
    completedToday: v.number(), remainingToday: v.number(),
    dailyBuyLimit: v.number(), buyCompletedToday: v.number(), buyRemainingToday: v.number(),
    cooldownUntil: v.number(), day: v.string() }),
  handler: async ctx => {
    const player = await requireBrokeragePlayer(ctx);
    const control = await searchControl(ctx);
    const settings = control ? await ctx.db.get(control.settingsVersionId) : null;
    const state = await searchPlayerState(ctx, player._id);
    const limit = settings?.settings.dailySellLimit ?? 3;
    const buyLimit = settings?.settings.dailyBuyLimit ?? 3;
    const day = brokerageDay(Date.now());
    const usage = await ctx.db.query('brokerageDailyUsage')
      .withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    const completedToday = usage?.sellCompleted ?? 0;
    return { enabled: Boolean(control?.enabled && settings?.settings.saleEnabled),
      paused: Boolean(control?.pauseNewSearches), dailyLimit: limit, completedToday,
      remainingToday: brokerageRemaining(limit, completedToday),
      dailyBuyLimit: buyLimit, buyCompletedToday: usage?.buyCompleted ?? 0,
      buyRemainingToday: brokerageRemaining(buyLimit, usage?.buyCompleted ?? 0),
      cooldownUntil: state?.cooldownUntil ?? 0, day };
  },
});

export const currentDeclaration = query({
  args: { sessionId: v.id('brokerageSaleSessions') },
  returns: v.union(declarationView, v.null()),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const row = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', session._id))
      .order('desc').first();
    return row ? publicDeclaration(row, session.revision) : null;
  },
});

export const saveDeclaration = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    requestId: v.string(), claim: brokerageSaleClaim },
  returns: declarationView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    validateRequestId(args.requestId);
    validateBrokerageSaleClaim(args.claim);
    const session = await ctx.db.get(args.sessionId), now = Date.now();
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const duplicate = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', session._id).eq('requestId', args.requestId)).unique();
    if (duplicate) {
      if (JSON.stringify(duplicate.claim) !== JSON.stringify(args.claim)) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicDeclaration(duplicate, session.revision);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const currentSession = await reconcile(ctx, session, now);
    if (!['ready', 'negotiating'].includes(currentSession.status)) throw new Error('BROKERAGE_SALE_DECLARATION_UNAVAILABLE');
    const priceStarted = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', currentSession._id)).first();
    if (priceStarted) throw new Error('BROKERAGE_SALE_PRICE_STARTED');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', currentSession.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== currentSession._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const previous = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', currentSession._id))
      .order('desc').first();
    const assessment = assessBrokerageSaleClaim(args.claim, currentSession.vehicleSnapshot);
    const fields = Object.entries(assessment.fields);
    const claimRevision = (previous?.claimRevision ?? 0) + 1;
    const id = await ctx.db.insert('brokerageSaleDeclarations', {
      playerId: player._id, sessionId: currentSession._id, requestId: args.requestId,
      claimRevision, claim: args.claim, assessmentOverall: assessment.overall,
      misleadingFields: fields.filter(([, value]) => value === 'misleading').map(([key]) => key),
      incompleteFields: fields.filter(([, value]) => value === 'incomplete').map(([key]) => key),
      unverifiableFields: fields.filter(([, value]) => value === 'unverifiable').map(([key]) => key),
      createdAt: now,
    });
    await ctx.db.patch(currentSession._id, { status: 'negotiating',
      revision: currentSession.revision + 1, updatedAt: now });
    return publicDeclaration((await ctx.db.get(id))!, currentSession.revision + 1);
  },
});

export const currentDialogue = query({
  args: { sessionId: v.id('brokerageSaleSessions') },
  returns: v.object({ opening: v.string(), topic: saleTopic, question: v.string(),
    turns: v.array(saleTurnView), maxTurns: v.number(), sessionRevision: v.number() }),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const turns = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_turn', q => q.eq('sessionId', session._id)).collect();
    const settingsVersion = await ctx.db.get(session.settingsVersionId);
    const opening = saleOpening(session.npcVisualKey, session._id,
      settingsVersion?.settings.saleBuyerOpeningLines, settingsVersion?.settings.saleTopicQuestions);
    const nextTopics = ['opening', 'mileage', 'body', 'damage', 'mechanical', 'evidence'] as const;
    const topic = nextTopics[turns.length % nextTopics.length];
    return { opening: opening.speech, topic, question: saleTopicQuestion(topic, session._id,
      settingsVersion?.settings.saleTopicQuestions, Math.floor(turns.length / nextTopics.length)),
      turns: turns.map(publicSaleTurn), maxTurns: SALE_MAX_TURNS, sessionRevision: session.revision };
  },
});

export const currentInspection = query({
  args: { sessionId: v.id('brokerageSaleSessions') },
  returns: v.union(inspectionView, v.null()),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const row = await ctx.db.query('brokerageSaleInspections')
      .withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
    return row ? publicInspection(row, session.revision) : null;
  },
});

export const decideInspection = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    requestId: v.string(), choice: v.union(v.literal('accept'), v.literal('decline'), v.literal('persuade')) },
  returns: inspectionView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const row = await ctx.db.query('brokerageSaleInspections')
      .withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
    if (!row) throw new Error('BROKERAGE_INSPECTION_UNAVAILABLE');
    if (row.decisionRequestId === args.requestId) {
      if (row.decisionChoice !== args.choice) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicInspection(row, session.revision);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const active = await reconcile(ctx, session, now);
    if (active.status !== 'negotiating' || row.status !== 'requested')
      throw new Error('BROKERAGE_INSPECTION_UNAVAILABLE');
    if (args.choice === 'persuade' && row.appealTried) throw new Error('BROKERAGE_INSPECTION_APPEAL_USED');
    const turns = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_turn', q => q.eq('sessionId', session._id)).order('desc').take(1);
    const trust = turns[0]?.trust ?? 50;
    const settingsVersion = await ctx.db.get(active.settingsVersionId);
    const waived = args.choice === 'persuade'
      && buyerAcceptsInspectionAppeal(active.npcVisualKey, trust,
        settingsVersion?.settings.saleInspectionAppealTrust);
    let result: ReturnType<typeof inspectSaleClaim> | null = null;
    if (args.choice === 'accept') {
      const declaration = await ctx.db.query('brokerageSaleDeclarations')
        .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', session._id))
        .order('desc').first();
      if (!declaration) throw new Error('BROKERAGE_SALE_DECLARATION_REQUIRED');
      result = inspectSaleClaim(row.kind, declaration.claim, active.vehicleSnapshot);
    }
    const status = args.choice === 'accept' ? 'completed'
      : args.choice === 'decline' ? 'declined' : waived ? 'waived' : 'requested';
    await ctx.db.patch(row._id, { status, decisionRequestId: args.requestId,
      decisionChoice: args.choice, appealTried: row.appealTried || args.choice === 'persuade',
      decidedAt: status === 'requested' ? undefined : now,
      observed: result ? [...result.observed] : row.observed,
      contradictions: result ? [...result.contradictions] : row.contradictions,
      unresolved: result ? [...result.unresolved] : row.unresolved });
    if (args.choice === 'decline') await releaseSale(ctx, active, 'buyer_left', now);
    else await ctx.db.patch(active._id, { revision: active.revision + 1, updatedAt: now });
    return publicInspection((await ctx.db.get(row._id))!, active.revision + 1);
  },
});

export const reply = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    requestId: v.string(), topic: saleTopic, choice: saleReply },
  returns: saleTurnView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const duplicate = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', session._id).eq('requestId', args.requestId)).unique();
    if (duplicate) {
      if (duplicate.topic !== args.topic || duplicate.reply !== args.choice) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicSaleTurn(duplicate);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const currentSession = await reconcile(ctx, session, now);
    if (currentSession.status !== 'negotiating') throw new Error('BROKERAGE_SALE_DIALOGUE_UNAVAILABLE');
    const priceStarted = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', currentSession._id)).first();
    if (priceStarted) throw new Error('BROKERAGE_SALE_PRICE_STARTED');
    const inspection = await ctx.db.query('brokerageSaleInspections')
      .withIndex('by_sessionId', q => q.eq('sessionId', currentSession._id)).unique();
    if (inspection?.status === 'requested') throw new Error('BROKERAGE_INSPECTION_DECISION_REQUIRED');
    const sellerReport = await ctx.db.query('brokerageSaleSelfReports')
      .withIndex('by_sessionId', q => q.eq('sessionId', currentSession._id)).unique();
    if (args.choice === 'show_record' && !sellerReport && (inspection?.status !== 'completed'
      || inspection.kind === 'visual')) throw new Error('BROKERAGE_EVIDENCE_NOT_AVAILABLE');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', currentSession.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== currentSession._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const declaration = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', currentSession._id))
      .order('desc').first();
    if (!declaration) throw new Error('BROKERAGE_SALE_DECLARATION_REQUIRED');
    const turns = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_turn', q => q.eq('sessionId', currentSession._id)).collect();
    if (turns.length >= SALE_MAX_TURNS) throw new Error('BROKERAGE_SALE_TURN_LIMIT');
    const playerText = salePlayerText(args.topic, args.choice, declaration.claim);
    const repeats = turns.filter(turn => turn.topic === args.topic && turn.playerText === playerText).length;
    // A buyer cannot know a hidden lie before an inspection or actual record is shown.
    const reportShared = sellerReport && (args.choice === 'show_record'
      || turns.some(turn => turn.reply === 'show_record'));
    const inspected = reportShared
      ? inspectSaleClaim('comprehensive', declaration.claim, currentSession.vehicleSnapshot)
      : inspection?.status === 'completed'
        ? inspectSaleClaim(inspection.kind, declaration.claim, currentSession.vehicleSnapshot) : null;
    const inspectionAssessment = inspected ? (args.choice === 'show_record' && inspected.contradictions.length
      ? 'misleading' : inspectedTopicAssessment(args.topic, inspected)) : null;
    const observedAssessment = inspectionAssessment ?? (args.choice === 'deny' || args.choice === 'selective'
      || saleTopicHasUnknown(args.topic, declaration.claim) ? 'incomplete' : 'truthful');
    const previous = turns[turns.length - 1];
    const settingsVersion = await ctx.db.get(currentSession.settingsVersionId);
    const response = saleBuyerResponse({ buyer: currentSession.npcVisualKey, topic: args.topic,
      reply: args.choice, observedAssessment, repeats,
      newEvidence: args.choice === 'show_record' && !turns.some(turn => turn.reply === 'show_record'),
      trust: previous?.trust ?? 50, patience: previous?.patience ?? 85 },
      settingsVersion?.settings.saleBuyerResponseLines,
      settingsVersion?.settings.saleSpecialResponseLines);
    const buyerLeaves = response.buyerLeaves || turns.length + 1 >= SALE_MAX_TURNS;
    const buyerText = buyerLeaves && !response.buyerLeaves
      ? 'Bu kadar konuştuk; şu an aracı alamayacağım.' : response.speech;
    const id = await ctx.db.insert('brokerageSaleTurns', { playerId: player._id,
      sessionId: currentSession._id, requestId: args.requestId,
      turn: turns.length + 1, sessionRevision: currentSession.revision + 1,
      topic: args.topic, reply: args.choice, claimRevision: declaration.claimRevision,
      playerText, buyerText, expression: buyerLeaves ? 'angry' : response.expression,
      trust: response.trust, patience: response.patience, buyerLeaves, createdAt: now });
    if (buyerLeaves) await releaseSale(ctx, currentSession, 'buyer_left', now);
    else {
      if (!inspection && new Set([...turns.map(turn => turn.topic), args.topic]).size >= 2) {
        const kind = buyerInspectionChoice({ buyer: currentSession.npcVisualKey,
          askingPrice: currentSession.askingPrice, marketValue: currentSession.vehicleSnapshot.marketValue,
          trust: response.trust }, settingsVersion?.settings);
        await ctx.db.insert('brokerageSaleInspections', { playerId: player._id,
          sessionId: currentSession._id, kind, status: 'requested', requestedAt: now,
          appealTried: false, observed: [], contradictions: [], unresolved: [], fee: 0 });
      }
      await ctx.db.patch(currentSession._id, { revision: currentSession.revision + 1, updatedAt: now });
    }
    return publicSaleTurn((await ctx.db.get(id))!);
  },
});

export const currentPrice = query({
  args: { sessionId: v.id('brokerageSaleSessions') },
  returns: v.union(priceView, v.null()),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const latest = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', session._id)).order('desc').first();
    return latest ? publicPrice(latest) : null;
  },
});

export const openPrice = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(), requestId: v.string() },
  returns: priceView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const duplicate = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', session._id).eq('requestId', args.requestId)).unique();
    if (duplicate) {
      if (duplicate.action !== 'open') throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicPrice(duplicate);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const active = await reconcile(ctx, session, now);
    if (active.status !== 'negotiating') throw new Error('BROKERAGE_SALE_PRICE_UNAVAILABLE');
    const prior = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', active._id)).first();
    if (prior) throw new Error('BROKERAGE_SALE_PRICE_STARTED');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', active.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== active._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const declaration = await ctx.db.query('brokerageSaleDeclarations')
      .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', active._id)).order('desc').first();
    if (!declaration) throw new Error('BROKERAGE_SALE_DECLARATION_REQUIRED');
    const turns = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_turn', q => q.eq('sessionId', active._id)).take(SALE_MAX_TURNS);
    if (turns.length < 2) throw new Error('BROKERAGE_SALE_DIALOGUE_REQUIRED');
    const inspection = await ctx.db.query('brokerageSaleInspections')
      .withIndex('by_sessionId', q => q.eq('sessionId', active._id)).unique();
    if (inspection?.status === 'requested') throw new Error('BROKERAGE_INSPECTION_DECISION_REQUIRED');
    const report = await ctx.db.query('brokerageSaleSelfReports')
      .withIndex('by_sessionId', q => q.eq('sessionId', active._id)).unique();
    const reportShared = !!report && turns.some(turn => turn.reply === 'show_record');
    const observedFields = new Set(inspection?.status === 'completed' ? inspection.observed : []);
    if (reportShared) for (const field of report.observed) observedFields.add(field);
    const state = await ctx.db.query('brokeragePlayers')
      .withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    const last = turns[turns.length - 1]!;
    const settingsVersion = await ctx.db.get(active.settingsVersionId);
    if (!settingsVersion) throw new Error('BROKERAGE_CONFIGURATION_ERROR');
    const bounds = salePriceBounds({ buyer: active.npcVisualKey, askingPrice: active.askingPrice,
      claim: declaration.claim, truth: active.vehicleSnapshot, observedFields: [...observedFields],
      trust: last.trust, bargainingSkill: state?.skills.bargaining ?? 1,
      budgetPercent: settingsVersion.settings.saleBuyerBudgetPercents?.[active.npcVisualKey] });
    const id = await ctx.db.insert('brokerageSaleOffers', { playerId: player._id, sessionId: active._id,
      requestId: args.requestId, round: 1, action: 'open', buyerPrice: bounds.openingOffer,
      ceiling: bounds.ceiling, patience: last.patience, outcome: 'open',
      buyerText: saleOpeningOfferText(active.npcVisualKey, bounds.openingOffer), createdAt: now });
    await ctx.db.patch(active._id, { revision: active.revision + 1, updatedAt: now });
    return publicPrice((await ctx.db.get(id))!);
  },
});

export const counterPrice = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    requestId: v.string(), sellerPrice: v.number() },
  returns: priceView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const duplicate = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', session._id).eq('requestId', args.requestId)).unique();
    if (duplicate) {
      if (duplicate.action !== 'counter' || duplicate.sellerPrice !== args.sellerPrice)
        throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicPrice(duplicate);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const active = await reconcile(ctx, session, now);
    if (active.status !== 'negotiating') throw new Error('BROKERAGE_SALE_PRICE_UNAVAILABLE');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', active.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== active._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const latest = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', active._id)).order('desc').first();
    if (!latest || !['open', 'countered'].includes(latest.outcome)) throw new Error('BROKERAGE_SALE_PRICE_UNAVAILABLE');
    const recent = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', active._id)).order('desc').take(4);
    const repeats = recent.filter(offer => offer.action === 'counter' && offer.sellerPrice === args.sellerPrice).length;
    const turns = await ctx.db.query('brokerageSaleTurns')
      .withIndex('by_sessionId_and_turn', q => q.eq('sessionId', active._id)).order('desc').take(1);
    const result = evaluateSaleCounter({ currentOffer: latest.buyerPrice, ceiling: latest.ceiling,
      sellerPrice: args.sellerPrice, askingPrice: active.askingPrice, round: latest.round,
      repeats, trust: turns[0]?.trust ?? 50, patience: latest.patience });
    const id = await ctx.db.insert('brokerageSaleOffers', { playerId: player._id, sessionId: active._id,
      requestId: args.requestId, round: latest.round + 1, action: 'counter', sellerPrice: args.sellerPrice,
      buyerPrice: result.buyerOffer, ceiling: latest.ceiling, patience: result.patience,
      outcome: result.outcome,
      buyerText: saleCounterText(active.npcVisualKey, result.outcome, result.buyerOffer), createdAt: now });
    if (result.outcome === 'buyer_left') await releaseSale(ctx, active, 'buyer_left', now);
    else await ctx.db.patch(active._id, { revision: active.revision + 1, updatedAt: now,
      ...(result.outcome === 'agreed' ? { status: 'agreed' as const, acceptedPrice: result.buyerOffer } : {}) });
    return publicPrice((await ctx.db.get(id))!);
  },
});

export const acceptPrice = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(), requestId: v.string() },
  returns: priceView,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const duplicate = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', session._id).eq('requestId', args.requestId)).unique();
    if (duplicate) {
      if (duplicate.action !== 'accept') throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return publicPrice(duplicate);
    }
    if (session.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const active = await reconcile(ctx, session, now);
    if (active.status !== 'negotiating') throw new Error('BROKERAGE_SALE_PRICE_UNAVAILABLE');
    const latest = await ctx.db.query('brokerageSaleOffers')
      .withIndex('by_sessionId_and_round', q => q.eq('sessionId', active._id)).order('desc').first();
    if (!latest || !['open', 'countered'].includes(latest.outcome)) throw new Error('BROKERAGE_SALE_PRICE_UNAVAILABLE');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', active.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== active._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const id = await ctx.db.insert('brokerageSaleOffers', { playerId: player._id, sessionId: active._id,
      requestId: args.requestId, round: latest.round + 1, action: 'accept',
      buyerPrice: latest.buyerPrice, ceiling: latest.ceiling, patience: latest.patience,
      outcome: 'agreed', buyerText: saleOfferAcceptedText(latest.buyerPrice), createdAt: now });
    await ctx.db.patch(active._id, { status: 'agreed', acceptedPrice: latest.buyerPrice,
      revision: active.revision + 1, updatedAt: now });
    return publicPrice((await ctx.db.get(id))!);
  },
});

export const start = mutation({
  args: { requestId: v.string(), vehicleGameId: v.optional(v.string()), askingPrice: v.optional(v.number()) },
  returns: saleResult,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    assertPlayerCanTrade(player);
    validateRequestId(args.requestId);
    const prior = await ctx.db.query('brokerageSaleSessions')
      .withIndex('by_playerId_and_requestId', q => q.eq('playerId', player._id).eq('requestId', args.requestId)).unique();
    if (prior) {
      if ((args.vehicleGameId !== undefined && prior.vehicleGameId !== args.vehicleGameId)
        || (args.askingPrice !== undefined && prior.askingPrice !== args.askingPrice)) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return { session: publicSale(await reconcile(ctx, prior, now)), serverNow: now, replayed: true };
    }
    await checkRateLimit(ctx, player._id, 'brokerage_sale_start', 30, 60_000);
    const control = await searchControl(ctx);
    if (!control?.enabled || control.pauseNewSearches) throw new Error('BROKERAGE_DISABLED');
    const config = await validatedSearchConfiguration(ctx, control);
    const settings = config.settings.settings;
    if (!settings.saleEnabled) throw new Error('BROKERAGE_SALE_DISABLED');
    const dailyLimit = settings.dailySellLimit ?? 3;
    const day = brokerageDay(now);
    const usage = await ctx.db.query('brokerageDailyUsage')
      .withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    if (!brokerageRemaining(dailyLimit, usage?.sellCompleted ?? 0)) throw new Error('BROKERAGE_DAILY_SELL_LIMIT');
    let state = await searchPlayerState(ctx, player._id);
    if (state?.activeSessionId) {
      const buy = await ctx.db.get(state.activeSessionId);
      if (!buy || buy.playerId !== player._id) throw new Error('BROKERAGE_CONFIGURATION_ERROR');
      const currentBuy = await reconcileBrokerageSession(ctx, buy._id, now);
      if (currentBuy && !isBrokerageTerminal(currentBuy.status)) throw new Error('BROKERAGE_ACTIVE_SESSION');
      state = await searchPlayerState(ctx, player._id);
    }
    if (state?.activeSaleSessionId) {
      const active = await ctx.db.get(state.activeSaleSessionId);
      if (active && !terminal.has(active.status) && active.conversationExpiresAt > now) throw new Error('BROKERAGE_ACTIVE_SESSION');
      if (active) await reconcile(ctx, active, now);
    }
    if (state && state.cooldownUntil > now) throw new Error('BROKERAGE_COOLDOWN');
    if ((args.vehicleGameId === undefined) !== (args.askingPrice === undefined)) throw new Error('BROKERAGE_INVALID_START');
    let chosenGameId = args.vehicleGameId;
    if (!chosenGameId) {
      const candidates = [] as Array<Doc<'vehicles'>>;
      for await (const row of ctx.db.query('vehicles')
        .withIndex('by_owner_deletionArchiveState', q => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))) {
        if (row.ownerType === 'player' && !row.collectibleOnly && !row.tkTokenListed
          && !row.tkTokenPurchasedAt && Number.isSafeInteger(row.marketValue) && row.marketValue > 0) candidates.push(row);
      }
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
      }
      for (const candidate of candidates) {
        try {
          await assertVehicleAvailable(ctx, candidate.gameId);
          let auctionActive = false;
          for (const status of ['scheduled', 'live'] as const) {
            if (await ctx.db.query('auctions').withIndex('by_vehicleGameId_status', q =>
              q.eq('vehicleGameId', candidate.gameId).eq('status', status)).first()) auctionActive = true;
          }
          if (!auctionActive) { chosenGameId = candidate.gameId; break; }
        } catch {
          // A busy garage vehicle is skipped; the final selection is checked again below.
        }
      }
      if (!chosenGameId) throw new Error('BROKERAGE_NO_ELIGIBLE_VEHICLE');
    }
    const { vehicle } = await assertVehicleAvailable(ctx, chosenGameId);
    if (vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id || vehicle.deletionArchiveState
      || vehicle.collectibleOnly || vehicle.tkTokenListed) throw new Error('BROKERAGE_VEHICLE_UNAVAILABLE');
    for (const auctionStatus of ['scheduled', 'live'] as const) {
      if (await ctx.db.query('auctions').withIndex('by_vehicleGameId_status', q =>
        q.eq('vehicleGameId', vehicle.gameId).eq('status', auctionStatus)).first()) throw new Error('BROKERAGE_AUCTION_ACTIVE');
    }
    const askingPrice = args.askingPrice ?? Math.min(1_000_000_000_000, vehicle.marketValue);
    if (!Number.isSafeInteger(askingPrice) || askingPrice < 1
      || askingPrice > Math.min(1_000_000_000_000, vehicle.marketValue * 2)) throw new Error('BROKERAGE_INVALID_ASKING_PRICE');
    const condition = await ctx.db.query('vehicleConditions')
      .withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    const snapshot = { brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim, year: vehicle.year,
      mileage: vehicle.mileage, marketValue: vehicle.marketValue,
      acquisitionPrice: vehicle.ownershipHistory[vehicle.ownershipHistory.length - 1]?.acquiredPrice ?? null,
      damageClass: condition?.damageClass ?? null, paintedParts: condition?.paintedParts ?? [],
      replacedParts: condition?.replacedParts ?? [], damagedParts: condition?.damagedParts ?? [],
      structuralCondition: condition?.structuralCondition ?? null, airbagStatus: condition?.airbagStatus ?? null,
      enginePercent: condition?.enginePercent ?? null, transmissionPercent: condition?.transmissionPercent ?? null,
      drivability: condition?.drivability ?? null, conditionKnown: Boolean(condition) };
    const weightedBuyers = config.candidates.map(npc => {
      const visualKey = npc.content.content?.visualKey
        ?? (npc.content.content ? PERSONALITY_VISUAL_KEY[npc.content.content.personality] : undefined);
      return { npc, visualKey, weight: visualKey ? (settings.saleBuyerWeights?.[visualKey] ?? 1) : 0 };
    }).filter(entry => entry.weight > 0);
    const totalWeight = weightedBuyers.reduce((sum, entry) => sum + entry.weight, 0);
    if (!totalWeight) throw new Error('BROKERAGE_NO_BUYER');
    let draw = Math.random() * totalWeight;
    const selected = weightedBuyers.find(entry => (draw -= entry.weight) < 0) ?? weightedBuyers[weightedBuyers.length - 1]!;
    const npc = selected.npc;
    const saleTravelMinMs = settings.saleTravelMinMs ?? settings.searchMinMs;
    const saleTravelMaxMs = settings.saleTravelMaxMs ?? settings.searchMaxMs;
    const duration = saleTravelMinMs + Math.floor(Math.random() * (saleTravelMaxMs - saleTravelMinMs + 1));
    const travelReadyAt = now + duration, conversationExpiresAt = travelReadyAt + settings.opportunityMs;
    const visualKey = selected.visualKey;
    if (!visualKey) throw new Error('BROKERAGE_NPC_VISUAL_MISSING');
    const sessionId = await ctx.db.insert('brokerageSaleSessions', { playerId: player._id,
      vehicleGameId: vehicle.gameId, status: 'traveling', revision: 0, requestId: args.requestId,
      settingsVersionId: config.settings._id, npcName: npc.content.npcName, npcVisualKey: visualKey,
      locationName: npc.content.locationName, vehicleSnapshot: snapshot, askingPrice,
      createdAt: now, updatedAt: now, travelReadyAt, conversationExpiresAt, reservedDailyRight: true });
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    if (lock) await ctx.db.patch(lock._id, { sessionId, active: true, expiresAt: conversationExpiresAt, updatedAt: now });
    else await ctx.db.insert('brokerageSaleLocks', { vehicleGameId: vehicle.gameId, sessionId,
      active: true, expiresAt: conversationExpiresAt, updatedAt: now });
    if (state) await ctx.db.patch(state._id, { activeSaleSessionId: sessionId, updatedAt: now });
    else await ctx.db.insert('brokeragePlayers', { playerId: player._id, skills: { ...INITIAL_BROKERAGE_SKILLS },
      revision: 0, activeSaleSessionId: sessionId, cooldownUntil: 0, updatedAt: now });
    await ctx.scheduler.runAt(travelReadyAt, reconcileJob, { sessionId });
    await ctx.scheduler.runAt(conversationExpiresAt, reconcileJob, { sessionId });
    return { session: publicSale((await ctx.db.get(sessionId))!), serverNow: now, replayed: false };
  },
});

export const resume = mutation({
  args: { sessionId: v.id('brokerageSaleSessions') }, returns: saleResult,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), row = await ctx.db.get(args.sessionId), now = Date.now();
    if (!row || row.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    return { session: publicSale(await reconcile(ctx, row, now)), serverNow: now, replayed: false };
  },
});

export const cancel = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(), requestId: v.string() },
  returns: saleResult,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), row = await ctx.db.get(args.sessionId), now = Date.now();
    validateRequestId(args.requestId);
    if (!row || row.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    if (row.status === 'cancelled' && row.closeRequestId === args.requestId) return { session: publicSale(row), serverNow: now, replayed: true };
    if (row.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    const current = await reconcile(ctx, row, now);
    if (!['traveling', 'ready', 'negotiating', 'agreed'].includes(current.status)) throw new Error('BROKERAGE_SALE_CANCEL_UNAVAILABLE');
    return { session: publicSale(await releaseSale(ctx, current, 'cancelled', now, args.requestId)), serverNow: now, replayed: false };
  },
});

// The conversation may only reach `agreed` through the server-side negotiation
// flow. This mutation never accepts a client-provided decision or sale price.
export const complete = mutation({
  args: { sessionId: v.id('brokerageSaleSessions'), expectedRevision: v.number(),
    quotedPrice: v.number(), requestId: v.string(), confirmed: v.literal(true) },
  returns: completionResult,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    validateRequestId(args.requestId);
    const fingerprint = `${args.sessionId}:${args.quotedPrice}:confirmed`;
    const byRequest = await ctx.db.query('brokerageSaleReceipts')
      .withIndex('by_playerId_and_requestId', q => q.eq('playerId', player._id).eq('requestId', args.requestId)).unique();
    if (byRequest) {
      if (byRequest.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return { receipt: publicReceipt(byRequest), replayed: true };
    }
    const bySession = await ctx.db.query('brokerageSaleReceipts')
      .withIndex('by_sessionId', q => q.eq('sessionId', args.sessionId)).unique();
    if (bySession) {
      if (bySession.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
      if (bySession.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_SALE_ALREADY_COMPLETED');
      return { receipt: publicReceipt(bySession), replayed: true };
    }
    const row = await ctx.db.get(args.sessionId), now = Date.now();
    if (!row || row.playerId !== player._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    if (row.revision !== args.expectedRevision) throw new Error('BROKERAGE_STALE_REVISION');
    if (row.status !== 'agreed' || now >= row.conversationExpiresAt || row.acceptedPrice !== args.quotedPrice
      || !Number.isSafeInteger(args.quotedPrice) || args.quotedPrice < 1
      || args.quotedPrice > row.askingPrice) throw new Error('BROKERAGE_SALE_NOT_AGREED');
    const state = await searchPlayerState(ctx, player._id);
    if (state?.activeSaleSessionId !== row._id) throw new Error('BROKERAGE_SALE_UNAVAILABLE');
    const lock = await ctx.db.query('brokerageSaleLocks')
      .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', row.vehicleGameId)).unique();
    if (!lock?.active || lock.sessionId !== row._id) throw new Error('BROKERAGE_SALE_LOCK_LOST');
    const vehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id
      || vehicle.deletionArchiveState || vehicle.availability?.activeListingGameId
      || vehicle.collectibleOnly || vehicle.tkTokenListed) throw new Error('BROKERAGE_VEHICLE_UNAVAILABLE');
    const snapshot = row.vehicleSnapshot;
    if (vehicle.brand !== snapshot.brand || vehicle.model !== snapshot.model || vehicle.mileage !== snapshot.mileage
      || vehicle.marketValue !== snapshot.marketValue) throw new Error('BROKERAGE_VEHICLE_CHANGED');
    const condition = await ctx.db.query('vehicleConditions')
      .withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    if ((condition?.damageClass ?? null) !== snapshot.damageClass
      || (condition?.drivability ?? null) !== snapshot.drivability
      || JSON.stringify(condition?.paintedParts ?? []) !== JSON.stringify(snapshot.paintedParts)
      || JSON.stringify(condition?.replacedParts ?? []) !== JSON.stringify(snapshot.replacedParts)
      || JSON.stringify(condition?.damagedParts ?? []) !== JSON.stringify(snapshot.damagedParts))
      throw new Error('BROKERAGE_VEHICLE_CHANGED');
    const settingsVersion = await ctx.db.get(row.settingsVersionId);
    if (!settingsVersion) throw new Error('BROKERAGE_CONFIGURATION_ERROR');
    const day = brokerageDay(now);
    const usage = await ctx.db.query('brokerageDailyUsage')
      .withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    if (!brokerageCompletionAllowed(settingsVersion.settings.dailySellLimit ?? 3,
      usage?.sellCompleted ?? 0, row.reservedDailyRight)) throw new Error('BROKERAGE_DAILY_SELL_LIMIT');
    const fee = marketFee(args.quotedPrice), proceeds = args.quotedPrice - fee;
    const basis = snapshot.acquisitionPrice ?? vehicle.lastSalePrice;
    await paySeller(ctx, player, args.quotedPrice, basis, args.quotedPrice,
      vehicle.gameId, vehicle.marketValue, true);
    const systemName = 'Sistem Stoku';
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle, eventKey: `${vehicle.gameId}:brokerage-sale:${row._id}`,
      ownerType: 'system', ownerId: 'system-brokerage-stock', ownerName: systemName,
      acquiredAt: now, acquiredPrice: args.quotedPrice, source: 'sale',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, { ownerType: 'system', ownerId: 'system-brokerage-stock', deletionArchiveState: undefined });
    await ctx.db.patch(vehicle._id, { ownerType: 'system', ownerId: 'system-brokerage-stock', ownerName: systemName,
      ownershipSummaryVersion: 1, ownershipEventsVersion: 1, lastSalePrice: args.quotedPrice,
      ownershipHistory });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    const transactionId = await insertTransactionWithMetrics(ctx, {
      listingGameId: `BROKERAGE-SALE-${row._id}`, vehicleGameId: vehicle.gameId,
      buyerType: 'system', buyerId: 'system-brokerage-stock', buyerName: row.npcName,
      sellerType: 'player', sellerId: player._id, sellerName: player.displayName,
      price: args.quotedPrice, commission: fee, source: 'brokerage',
      vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      vehicleBrand: vehicle.brand,
      vehiclePhotoStorageId: vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId,
      sellerAccounting: { acquisition: basis, saleFees: fee, proceeds, margin: proceeds - basis },
      completedAt: now,
    });
    const receiptId = await ctx.db.insert('brokerageSaleReceipts', {
      playerId: player._id, sessionId: row._id, requestId: args.requestId,
      payloadFingerprint: fingerprint, vehicleGameId: vehicle.gameId, transactionId,
      price: args.quotedPrice, fee, proceeds, day, createdAt: now,
    });
    const stockEligible = saleStockConditionEligible(condition, settingsVersion.settings);
    const stockMinHours = settingsVersion.settings.saleStockMinHours ?? 6;
    const stockMaxHours = settingsVersion.settings.saleStockMaxHours ?? 24;
    const eligibleAt = now + (stockMinHours + (Math.abs(row._id.length + vehicle.gameId.length)
      % (stockMaxHours - stockMinHours + 1))) * 60 * 60 * 1000;
    await ctx.db.insert('brokerageSystemStock', { vehicleGameId: vehicle.gameId,
      saleSessionId: row._id, saleReceiptId: receiptId, status: stockEligible ? 'pending' : 'blocked',
      eligibleAt, createdAt: now, updatedAt: now });
    if (usage) await ctx.db.patch(usage._id, { sellCompleted: usage.sellCompleted + 1, updatedAt: now });
    else await ctx.db.insert('brokerageDailyUsage', { playerId: player._id, day,
      buyCompleted: 0, sellCompleted: 1, updatedAt: now });
    await ctx.db.patch(lock._id, { active: false, updatedAt: now });
    await ctx.db.patch(row._id, { status: 'sold', revision: row.revision + 1, closedAt: now, updatedAt: now });
    await ctx.db.patch(state._id, { activeSaleSessionId: undefined,
      cooldownUntil: now + settingsVersion.settings.cooldownMs, updatedAt: now });
    await insertNotification(ctx, { playerId: player._id, type: 'sale', title: 'Simsarlık satışı tamamlandı',
      message: `${vehicle.brand} ${vehicle.model} aracın ${new Intl.NumberFormat('tr-TR').format(args.quotedPrice)} ₺ karşılığında satıldı. ${new Intl.NumberFormat('tr-TR').format(proceeds)} ₺ hesabına geçti.`,
      read: false, createdAt: now });
    return { receipt: { transactionId, vehicleGameId: vehicle.gameId, price: args.quotedPrice,
      fee, proceeds, day }, replayed: false };
  },
});

export const reconcileScheduled = internalMutation({
  args: { sessionId: v.id('brokerageSaleSessions') }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.sessionId);
    if (row) await reconcile(ctx, row, Date.now());
    return null;
  },
});
