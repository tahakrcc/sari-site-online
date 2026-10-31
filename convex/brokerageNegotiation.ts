import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference } from 'convex/server';
import { query, type MutationCtx } from './_generated/server';
import { mutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import { assertBrokerageRevision, assertBrokerageTurn, commitBrokerageTransition, isBrokerageTerminal, publicBrokerageSession, requireOwnedBrokerageSession, validateBrokerageSettings } from './lib/brokerage';
import { reconcileBrokerageSession, searchPlayerState, validateRequestId } from './lib/brokerageSearch';
import { validateBrokerageContent, type BrokerageContent } from './lib/brokerageContent';
import { brokerageSessionView } from './lib/brokerageValidators';
import { clampNegotiation, conversationView, dialogueChoiceText, initialNegotiation, inspectionAppealSucceeds, PERSONALITY_APPROACH, requiredOffer } from './lib/brokerageNegotiation';
import { availableBalance } from './lib/balance';
import { playerCanTrade } from './lib/players';
import { marketEstimate } from './lib/brokerageSkills';
import { PERSONALITY_VISUAL_KEY, advanceDialogueNegotiation, repetitionResponse, dialogueAcknowledgement,
  naturalSellerSpeech, sellerOfferSpeech } from './lib/brokerageNegotiation';

const argsBase = { sessionId: v.id('brokerageSessions'), expectedRevision: v.number(), requestId: v.string() };
const resultView = v.object({ session: brokerageSessionView, serverNow: v.number(), replayed: v.boolean() });
type Session = Doc<'brokerageSessions'>;
type Base = { sessionId: Id<'brokerageSessions'>; expectedRevision: number; requestId: string };
const reconcileJob = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSessions'> }, null>('brokerage:reconcileScheduled') as unknown as FunctionReference<'mutation', 'internal', { sessionId: Id<'brokerageSessions'> }, null>;

async function readContent(ctx: MutationCtx, session: Session): Promise<BrokerageContent> {
  const version = await ctx.db.get(session.contentVersionId);
  if (!version || version.status === 'draft' || !version.content || validateBrokerageContent(version.content, session.settingsSnapshot.maxTurns).length) throw new Error('BROKERAGE_INVALID_CONTENT');
  return version.content;
}

async function prepare(ctx: MutationCtx, args: Base, action: string, payload: string) {
  const owned = await requireOwnedBrokerageSession(ctx, args.sessionId), now = Date.now();
  validateRequestId(args.requestId);
  const fingerprint = JSON.stringify([action, args.expectedRevision, payload]);
  const requestId = `talk_${args.requestId}`;
  const receipt = await ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', args.sessionId).eq('requestId', requestId)).unique();
  if (receipt && receipt.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
  const session = (await reconcileBrokerageSession(ctx, owned._id, now))!;
  if (receipt) return { session, now, fingerprint, requestId, skip: true };
  if (session.status === 'expired') return { session, now, fingerprint, requestId, skip: true };
  assertBrokerageRevision(session, args.expectedRevision);
  const player = await ctx.db.get(session.playerId), state = await searchPlayerState(ctx, session.playerId);
  if (!player || !playerCanTrade(player, now)) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
  if (!state || state.activeSessionId !== session._id) throw new Error('BROKERAGE_ACTIVE_POINTER_MISMATCH');
  return { session, now, fingerprint, requestId, skip: false };
}

async function reply(ctx: MutationCtx, sessionId: Id<'brokerageSessions'>, now: number, replayed: boolean) {
  return { session: publicBrokerageSession((await ctx.db.get(sessionId))!), serverNow: now, replayed };
}

export const beginConversation = mutation({
  args: argsBase, returns: resultView,
  handler: async (ctx, args) => {
    const p = await prepare(ctx, args, 'begin', '');
    if (p.skip) return reply(ctx, args.sessionId, p.now, true);
    const content = await readContent(ctx, p.session), state = (await searchPlayerState(ctx, p.session.playerId))!;
    const secret = await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', args.sessionId)).unique();
    if (!secret || secret.playerId !== p.session.playerId) throw new Error('BROKERAGE_MISSING_TRUTH');
    const node = content.nodes.find(n => n.id === content.entryNodeId)!;
    await commitBrokerageTransition(ctx, { sessionId: args.sessionId, expectedRevision: args.expectedRevision,
      requestId: `begin_${args.requestId}`, command: { kind: 'begin', skills: state.skills }, now: p.now });
    await ctx.db.patch(secret._id, { negotiation: initialNegotiation(secret) });
    await ctx.db.patch(args.sessionId, { dialogueNodeId: node.id, speech: node.speech, offerEnabled: node.opensOffers,
      sellerVisualKey: p.session.sellerVisualKey ?? PERSONALITY_VISUAL_KEY[content.personality],
      marketEstimate: marketEstimate(String(args.sessionId), p.session.claim.askingPrice, state.skills.marketKnowledge),
      conversation: conversationView(node, state.skills, [], 'neutral', null, content.personality) });
    // Separate stable public fingerprint avoids rereading changed player skills on retries.
    await ctx.db.insert('brokerageSessionEvents', { sessionId: args.sessionId, playerId: p.session.playerId,
      requestId: p.requestId, payloadFingerprint: p.fingerprint, action: 'begin_conversation', fromRevision: p.session.revision,
      toRevision: p.session.revision + 1, resultingStatus: 'negotiating', createdAt: p.now, sellerText: node.speech });
    const started = (await ctx.db.get(args.sessionId))!;
    await ctx.scheduler.runAt(started.conversationExpiresAt!, reconcileJob, { sessionId: args.sessionId });
    return reply(ctx, args.sessionId, p.now, false);
  },
});

async function turnContext(ctx: MutationCtx, session: Session, now: number) {
  assertBrokerageTurn(session, session.revision, now);
  const content = await readContent(ctx, session);
  const node = content.nodes.find(n => n.id === session.dialogueNodeId);
  const secret = await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
  if (!node || !session.conversationSkills || !secret || secret.playerId !== session.playerId || !secret.negotiation) throw new Error('BROKERAGE_INVALID_CONVERSATION');
  return { content, node, secret, negotiation: secret.negotiation, skills: session.conversationSkills };
}

async function commitTurn(ctx: MutationCtx, p: Awaited<ReturnType<typeof prepare>>, patch: Partial<Session>,
  secret: Doc<'brokerageSessionSecrets'>, negotiation: NonNullable<Doc<'brokerageSessionSecrets'>['negotiation']>, playerText: string, amount?: number) {
  const turn = p.session.turn + 1;
  let status = patch.status ?? 'negotiating';
  let speech = patch.speech ?? p.session.speech;
  if (status === 'negotiating' && (turn >= p.session.settingsSnapshot.maxTurns || negotiation.patience <= 0)) {
    status = 'seller_left'; speech = 'Bu görüşmede anlaşamadık. Başka bir zaman görüşürüz.';
  }
  await ctx.db.patch(secret._id, { negotiation });
  await ctx.db.patch(p.session._id, { ...patch, speech, status, turn, revision: p.session.revision + 1, updatedAt: p.now,
    ...(status === 'seller_left' && patch.conversation ? { conversation: { ...patch.conversation, expression: 'angry' as const, choices: [] } } : {}),
    ...(status !== 'negotiating' ? { offerEnabled: false } : {}), ...(isBrokerageTerminal(status) ? { closedAt: p.now } : {}) });
  if (isBrokerageTerminal(status)) {
    const state = (await searchPlayerState(ctx, p.session.playerId))!;
    await ctx.db.patch(state._id, { activeSessionId: undefined, lastSessionId: p.session._id,
      cooldownUntil: p.now + p.session.settingsSnapshot.cooldownMs, updatedAt: p.now, revision: state.revision + 1 });
  }
  await ctx.db.insert('brokerageSessionEvents', { sessionId: p.session._id, playerId: p.session.playerId,
    requestId: p.requestId, payloadFingerprint: p.fingerprint, action: amount === undefined ? 'choice' : 'offer',
    fromRevision: p.session.revision, toRevision: p.session.revision + 1, resultingStatus: status, createdAt: p.now,
    playerText, sellerText: speech, ...(amount === undefined ? {} : { amount }) });
}

export const selectChoice = mutation({
  args: { ...argsBase, choiceId: v.string() }, returns: resultView,
  handler: async (ctx, args) => {
    const p = await prepare(ctx, args, 'choice', args.choiceId);
    if (p.skip) return reply(ctx, args.sessionId, p.now, true);
    const t = await turnContext(ctx, p.session, p.now);
    const choice = t.node.choices.find(c => c.id === args.choiceId);
    if (!choice) throw new Error('BROKERAGE_INVALID_CHOICE');
    if (choice.minimumSkill && t.skills[choice.minimumSkill.skill] < choice.minimumSkill.level) throw new Error('BROKERAGE_SKILL_REQUIRED');
    if (choice.requiresFact && !p.session.learnedFacts?.includes(choice.requiresFact)) throw new Error('BROKERAGE_FACT_REQUIRED');
    const target = t.content.nodes.find(n => n.id === choice.nextNodeId)!;
    const approach = choice.approach ?? 'openness';
    const topic = JSON.stringify([choice.id, choice.nextNodeId]);
    const freshEvidence = choice.requiresFact === 'inspection_report' && !!p.session.learnedFacts?.includes('inspection_report') && !t.negotiation.tactics.includes('discussed_report') && !t.negotiation.tactics.includes('verified_report');
    const repeats = freshEvidence ? 0 : t.negotiation.tactics.filter(value => value === `topic:${topic}`).length;
    const matched = approach === PERSONALITY_APPROACH[t.content.personality];
    const negotiation = advanceDialogueNegotiation(t.negotiation, { sessionId: String(p.session._id), turn: p.session.turn,
      persuasion: t.skills.persuasion, personality: t.content.personality, approach, topic, freshEvidence,
      verifiedEvidence: p.session.pricingProfile === 'checked_margin_v1' && choice.requiresFact === 'inspection_report'
        && !!p.session.learnedFacts?.includes('inspection_report'),
    });
    // An authored agreement node means "ready for a priced offer", never free acceptance.
    const next = target.kind === 'agreement' ? t.node : target;
    const reaction = repetitionResponse(t.content.personality, repeats);
    const expression = repeats ? reaction.expression : matched ? 'pleased' : 'neutral';
    const authoredSpeech = naturalSellerSpeech(target.kind === 'agreement'
      ? 'Anlaşabilmemiz için teklif tutarını yazmalısın.' : target.speech, p.session.claim);
    const speech = target.kind === 'exit' ? authoredSpeech : `${repeats ? reaction.speech : dialogueAcknowledgement(t.content.personality, String(p.session._id), p.session.turn, approach)} ${authoredSpeech}`;
    await commitTurn(ctx, p, { dialogueNodeId: next.id, speech,
      status: target.kind === 'exit' ? 'cancelled' : 'negotiating', offerEnabled: next.opensOffers || target.kind === 'agreement',
      conversation: conversationView(next, t.skills, p.session.learnedFacts ?? [], expression, p.session.conversation?.counterPrice ?? null, t.content.personality) },
    t.secret, negotiation, dialogueChoiceText(choice, t.skills));
    return reply(ctx, args.sessionId, p.now, false);
  },
});

export const offer = mutation({
  args: { ...argsBase, amount: v.number() }, returns: resultView,
  handler: async (ctx, args) => {
    if (!Number.isSafeInteger(args.amount) || args.amount <= 0) throw new Error('BROKERAGE_INVALID_OFFER');
    const p = await prepare(ctx, args, 'offer', String(args.amount));
    if (p.skip) return reply(ctx, args.sessionId, p.now, true);
    const t = await turnContext(ctx, p.session, p.now);
    if (!p.session.offerEnabled) throw new Error('BROKERAGE_OFFERS_LOCKED');
    const player = (await ctx.db.get(p.session.playerId))!;
    if (args.amount > availableBalance(player)) throw new Error('BROKERAGE_INSUFFICIENT_BALANCE');
    if (args.amount > p.session.claim.askingPrice) throw new Error('BROKERAGE_ABOVE_ASKING');
    const calculatedThreshold = requiredOffer(p.session.claim.askingPrice, t.secret.floorPrice, t.skills.bargaining,
      t.negotiation.concession, t.negotiation.trust, t.content.personality);
    // A server-issued quote stays firm for this live conversation. Subsequent
    // trust loss must not silently make the seller reject their own quoted price.
    // Ignore invalid quotes: neither old/corrupt quotes nor bonuses cross the floor.
    const priorQuote = p.session.conversation?.counterPrice;
    const threshold = priorQuote !== null && priorQuote !== undefined && Number.isSafeInteger(priorQuote)
      && priorQuote >= t.secret.floorPrice && priorQuote <= p.session.claim.askingPrice
      ? Math.min(calculatedThreshold, priorQuote)
      : calculatedThreshold;
    const accepted = args.amount >= threshold;
    const repeated = t.negotiation.lastOffer !== undefined && args.amount <= t.negotiation.lastOffer;
    const repeats = repeated && !accepted ? t.negotiation.tactics.filter(value => value === 'offer-repeat').length + 1 : 0;
    const reaction = repetitionResponse(t.content.personality, repeats, true);
    const low = args.amount < t.secret.floorPrice;
    const negotiation = { ...t.negotiation, lastOffer: args.amount,
      tactics: [...t.negotiation.tactics, ...(repeats ? ['offer-repeat'] : [])],
      trust: clampNegotiation(t.negotiation.trust - (repeated ? 8 : low ? 5 : 0)),
      patience: clampNegotiation(t.negotiation.patience - (repeats ? reaction.loss : low ? 20 : 8)) };
    // Only an actionable seller quote is public, never the hidden floor/valuation.
    const counterPrice = accepted ? null : threshold;
    const speech = repeats && !accepted ? reaction.speech
      : sellerOfferSpeech(t.content.personality, args.amount, counterPrice, accepted, low);
    await commitTurn(ctx, p, { status: accepted ? 'agreed' : 'negotiating', speech,
      ...(accepted ? { acceptedPrice: args.amount } : {}),
      conversation: conversationView(t.node, t.skills, p.session.learnedFacts ?? [], accepted ? 'deal-ready' : repeats ? reaction.expression : 'skeptical', counterPrice, t.content.personality) },
    t.secret, negotiation, `${args.amount} ₺ teklif ediyorum.`, args.amount);
    return reply(ctx, args.sessionId, p.now, false);
  },
});

export const appealInspection = mutation({
  args: argsBase, returns: resultView,
  handler: async (ctx, args) => {
    const p = await prepare(ctx, args, 'inspection_appeal', '');
    if (p.skip) return reply(ctx, args.sessionId, p.now, true);
    const t = await turnContext(ctx, p.session, p.now);
    if (t.content.inspectionPolicy !== 'soft_refusal') throw new Error('BROKERAGE_INSPECTION_APPEAL_NOT_AVAILABLE');
    if (t.secret.inspectionAppeal) throw new Error('BROKERAGE_INSPECTION_APPEAL_USED');
    if (p.session.turn >= p.session.settingsSnapshot.maxTurns - 1) throw new Error('BROKERAGE_INSUFFICIENT_TURNS');
    const approved = inspectionAppealSucceeds(String(p.session._id), t.skills.persuasion);
    await ctx.db.patch(t.secret._id, { inspectionAppeal: { approved, skill: t.skills.persuasion, at: p.now } });
    const speech = approved ? 'Peki, kapsamlı ekspertize izin veriyorum. Ücreti ayrıca onaylamalısın.'
      : 'İnceleme konusunda kararım değişmedi. Bu yanıt aracın hasarlı veya temiz olduğu anlamına gelmez.';
    await commitTurn(ctx, p, { speech, conversation: conversationView(t.node, t.skills, p.session.learnedFacts ?? [],
      approved ? 'pleased' : 'skeptical', p.session.conversation?.counterPrice ?? null, t.content.personality) },
    t.secret, t.negotiation, 'İnceleme iznini bir kez daha değerlendirmenizi rica ediyorum.');
    return reply(ctx, args.sessionId, p.now, false);
  },
});

export const history = query({
  args: { sessionId: v.id('brokerageSessions') },
  returns: v.array(v.object({ revision: v.number(), playerText: v.union(v.string(), v.null()), sellerText: v.string(), amount: v.union(v.number(), v.null()) })),
  handler: async (ctx, args) => {
    const session = await requireOwnedBrokerageSession(ctx, args.sessionId);
    validateBrokerageSettings(session.settingsSnapshot);
    // Non-dialogue receipts (inspection, settlement) cannot crowd out speech.
    const groups = await Promise.all(['begin_conversation', 'choice', 'offer'].map(action =>
      ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_action_and_toRevision', q => q.eq('sessionId', args.sessionId).eq('action', action))
        .order('asc').take(session.settingsSnapshot.maxTurns + 1)));
    const events = groups.flat().sort((a, b) => a.toRevision - b.toRevision);
    return events.flatMap(event => event.sellerText === undefined ? [] : [{ revision: event.toRevision,
      playerText: event.playerText ?? null, sellerText: event.sellerText, amount: event.amount ?? null }]);
  },
});
