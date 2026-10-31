import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { mutation, internalMutation } from './functions';
import { attachBrokerageSession, brokerageSearchDuration, commitBrokerageTransition, INITIAL_BROKERAGE_SKILLS, isBrokerageTerminal, publicBrokerageSession, requireBrokeragePlayer, requireOwnedBrokerageSession } from './lib/brokerage';
import { brokerageCurrentView, brokeragePreferences, brokerageSessionView, brokerageStartResult } from './lib/brokerageValidators';
import { preferenceFingerprint, reconcileBrokerageSession, searchControl, searchPlayerState, validatedSearchConfiguration, validSearchPreferences, validateRequestId } from './lib/brokerageSearch';
import { checkRateLimit } from './lib/rateLimit';
import { campaignPool, matchesPreferences, selectCampaign } from './lib/brokerageCampaigns';
import { receipt, receiptView } from './brokeragePurchases';
import { PERSONALITY_VISUAL_KEY } from './lib/brokerageNegotiation';
import { brokerageVarietyWeight } from './lib/brokerageVariety';
import { brokerageDay, brokerageRemaining } from './lib/brokerageDailyLimits';

// Explicit internal reference until the next approved deployment regenerates API types.
// This does not expose the job publicly or modify generated files.
const reconcileJob = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSessions'> }, null>('brokerage:reconcileScheduled') as unknown as FunctionReference<'mutation', 'internal', { sessionId: Id<'brokerageSessions'> }, null>;

export const session = query({
  args: { sessionId: v.id('brokerageSessions') },
  returns: brokerageSessionView,
  handler: async (ctx, args) => publicBrokerageSession(await requireOwnedBrokerageSession(ctx, args.sessionId)),
});

export const history = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ session: brokerageSessionView, createdAt: v.number(), closedAt: v.union(v.number(), v.null()), purchase: v.union(receiptView, v.null()) })),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx);
    if (!Number.isInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 50) throw new Error('BROKERAGE_PAGE_LIMIT');
    const page = await ctx.db.query('brokerageSessions').withIndex('by_playerId_and_createdAt', q => q.eq('playerId', player._id)).order('desc').paginate(args.paginationOpts);
    return { ...page, page: await Promise.all(page.page.map(async session => {
      const purchase = await ctx.db.query('brokeragePurchases').withIndex('by_sessionId', q => q.eq('sessionId', session._id)).unique();
      return { session: publicBrokerageSession(session), createdAt: session.createdAt, closedAt: session.closedAt ?? null,
        purchase: purchase?.playerId === player._id ? receipt(purchase) : null };
    })) };
  },
});

export const current = query({
  args: {}, returns: brokerageCurrentView,
  handler: async ctx => {
    const player = await requireBrokeragePlayer(ctx);
    const control = await searchControl(ctx), state = await searchPlayerState(ctx, player._id);
    const active = state?.activeSessionId ? await ctx.db.get(state.activeSessionId) : null;
    const last = state?.lastSessionId ? await ctx.db.get(state.lastSessionId) : null;
    const campaign = control?.enabled && !control.pauseNewSearches ? await selectCampaign(ctx, player._id, Date.now()) : null;
    const vehicleTypes = new Set<'car' | 'suv'>(), conditions = new Set<'normal' | 'needs_work'>();
    for (const id of [...(control?.candidateIds ?? []).slice(0, 40), ...(campaign?.candidateIds ?? []).slice(0, 40)]) {
      const candidate = await ctx.db.get(id);
      if (candidate) { vehicleTypes.add(candidate.vehicleType); conditions.add(candidate.condition); }
    }
    return { enabled: control?.enabled ?? false, pauseNewSearches: control?.pauseNewSearches ?? false,
      ...(campaign ? { specialWindow: { name: campaign.name, startsAt: campaign.startsAt, endsAt: campaign.endsAt,
        disclaimer: 'Kampanya başına bir karşılaşma. Özel araç temiz veya kârlı olmak zorunda değildir.' } } : {}),
      cooldownUntil: state?.cooldownUntil ?? 0, skills: state?.skills ?? INITIAL_BROKERAGE_SKILLS,
      activeSession: active?.playerId === player._id && !isBrokerageTerminal(active.status) ? publicBrokerageSession(active) : null,
      lastSession: last?.playerId === player._id ? publicBrokerageSession(last) : null,
      availablePreferences: { vehicleTypes: [...vehicleTypes], conditions: [...conditions] } };
  },
});

export const start = mutation({
  args: { requestId: v.string(), preferences: brokeragePreferences }, returns: brokerageStartResult,
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    const fail = (reason: 'disabled' | 'maintenance' | 'no_pool' | 'cooldown' | 'daily_limit' | 'invalid_preferences' | 'rate_limited' | 'request_conflict' | 'configuration_error', retryAt: number | null = null) => ({ ok: false as const, reason, retryAt, serverNow: now });
    if (!validSearchPreferences(args.preferences)) return fail('invalid_preferences');
    const fingerprint = preferenceFingerprint(args.preferences);
    const receipt = await ctx.db.query('brokerageStartRequests').withIndex('by_playerId_and_requestId', q => q.eq('playerId', player._id).eq('requestId', args.requestId)).unique();
    if (receipt) {
      if (receipt.preferenceFingerprint !== fingerprint) return fail('request_conflict');
      const old = await ctx.db.get(receipt.sessionId);
      if (!old || old.playerId !== player._id) return fail('configuration_error');
      const reconciled = await reconcileBrokerageSession(ctx, old._id, now);
      return { ok: true as const, session: publicBrokerageSession(reconciled!), serverNow: now, replayed: true };
    }
    try { await checkRateLimit(ctx, player._id, 'brokerage_start', 30, 60_000); }
    catch (error) {
      if (error instanceof Error && error.message === 'Çok hızlı işlem yapıyorsunuz. Lütfen biraz sonra tekrar deneyin.') return fail('rate_limited');
      throw error;
    }
    let state = await searchPlayerState(ctx, player._id);
    if (state?.activeSaleSessionId) {
      const sale = await ctx.db.get(state.activeSaleSessionId);
      if (sale && !['sold', 'cancelled', 'buyer_left', 'expired', 'technical_error'].includes(sale.status)
        && sale.conversationExpiresAt > now) return fail('cooldown', sale.conversationExpiresAt);
    }
    if (state?.activeSessionId) {
      const active = await ctx.db.get(state.activeSessionId);
      if (!active || active.playerId !== player._id) return fail('configuration_error');
      const reconciled = await reconcileBrokerageSession(ctx, active._id, now);
      if (reconciled && !isBrokerageTerminal(reconciled.status)) {
        await ctx.db.insert('brokerageStartRequests', { playerId: player._id, requestId: args.requestId, preferenceFingerprint: fingerprint, sessionId: active._id, createdAt: now });
        return { ok: true as const, session: publicBrokerageSession(reconciled), serverNow: now, replayed: true };
      }
      state = await searchPlayerState(ctx, player._id);
    }
    const control = await searchControl(ctx);
    if (!control?.enabled) return fail('disabled');
    if (control.pauseNewSearches) return fail('maintenance');
    if (state && state.cooldownUntil > now) return fail('cooldown', state.cooldownUntil);
    let configuration;
    try { configuration = await validatedSearchConfiguration(ctx, control); } catch { return fail('configuration_error'); }
    const day = brokerageDay(now);
    const usage = await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    if (!brokerageRemaining(configuration.settings.settings.dailyBuyLimit ?? 3, usage?.buyCompleted ?? 0)) return fail('daily_limit');
    let campaign = await selectCampaign(ctx, player._id, now);
    let eligible = configuration.candidates.filter(({ candidate: c }) => matchesPreferences(c, args.preferences));
    if (campaign) {
      let special;
      try { special = (await campaignPool(ctx, campaign, configuration.candidates, configuration.settings.settings.maxTurns))
        .filter(({ candidate: c }) => matchesPreferences(c, args.preferences)); } catch { return fail('configuration_error'); }
      if (special.length) eligible = special;
      else campaign = null;
    }
    if (!eligible.length) return fail('no_pool');
    // Preserve campaign probabilities. Only normal new searches use variety;
    // receipt/active-session returns above never reroll a fixed result.
    const history = campaign ? [] : await ctx.db.query('brokerageSessions')
      .withIndex('by_playerId_and_createdAt', q => q.eq('playerId', player._id)).order('desc').take(20);
    const recent = history.map(row => ({ candidateId: row.candidateId, model3d: row.model3d,
      visualKey: row.sellerVisualKey, foundAt: row.foundAt, conversationStartedAt: row.conversationStartedAt }));
    const weights = eligible.map(row => brokerageVarietyWeight(row.candidate.weight, {
      candidateId: row.candidate._id, model3d: row.candidate.model3d,
      visualKey: row.content.content!.visualKey ?? PERSONALITY_VISUAL_KEY[row.content.content!.personality],
    }, recent));
    const totalWeight = weights.reduce((total, weight) => total + weight, 0);
    let roll = Math.random() * totalWeight;
    const selected = eligible.find((_row, index) => (roll -= weights[index]) < 0) ?? eligible[eligible.length - 1];
    const settings = configuration.settings.settings, connections = state?.skills.connections ?? 1;
    const baseDuration = settings.searchMinMs + Math.floor(Math.random() * (settings.searchMaxMs - settings.searchMinMs + 1));
    const pool = campaign ? 'special' as const : 'normal' as const;
    const searchReadyAt = now + brokerageSearchDuration(baseDuration, connections, pool, settings);
    const opportunityExpiresAt = searchReadyAt + settings.opportunityMs;
    const { candidate, content } = selected;
    const sessionId = await ctx.db.insert('brokerageSessions', {
      playerId: player._id, status: 'searching', revision: 0, settingsVersionId: configuration.settings._id, contentVersionId: content._id,
      settingsSnapshot: settings, pool, searchConnectionsLevel: connections, preferences: args.preferences,
      ...(campaign ? { campaignId: campaign._id, campaignName: campaign.name } : {}),
      candidateId: candidate._id, catalogId: candidate.catalogId, model3d: candidate.model3d,
      vehicleMetadata: selected.vehicleMetadata,
      createdAt: now, updatedAt: now, searchReadyAt, opportunityExpiresAt, turn: 0, offerEnabled: false, inspectionStatus: 'idle',
      sellerName: content.npcName, locationName: content.locationName, claim: candidate.claim,
      sellerVisualKey: content.content!.visualKey ?? PERSONALITY_VISUAL_KEY[content.content!.personality],
      ...(candidate.pricing ? { pricingProfile: candidate.pricing.version } : {}),
    });
    await ctx.db.insert('brokerageSessionSecrets', { sessionId, playerId: player._id, ...candidate.truth, fixedAt: now });
    await attachBrokerageSession(ctx, sessionId, now);
    if (campaign) await ctx.db.patch(campaign._id, { startedCount: campaign.startedCount + 1 });
    await ctx.db.insert('brokerageStartRequests', { playerId: player._id, requestId: args.requestId, preferenceFingerprint: fingerprint, sessionId, createdAt: now });
    await ctx.scheduler.runAt(searchReadyAt, reconcileJob, { sessionId });
    await ctx.scheduler.runAt(opportunityExpiresAt, reconcileJob, { sessionId });
    return { ok: true as const, session: publicBrokerageSession((await ctx.db.get(sessionId))!), serverNow: now, replayed: false };
  },
});

export const resume = mutation({
  args: { sessionId: v.optional(v.id('brokerageSessions')) }, returns: v.object({ session: v.union(v.null(), brokerageSessionView), serverNow: v.number() }),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    const state = await searchPlayerState(ctx, player._id);
    const sessionId = args.sessionId ?? state?.activeSessionId ?? state?.lastSessionId;
    if (!sessionId) return { session: null, serverNow: now };
    await requireOwnedBrokerageSession(ctx, sessionId);
    const result = await reconcileBrokerageSession(ctx, sessionId, now);
    return { session: result ? publicBrokerageSession(result) : null, serverNow: now };
  },
});

export const cancel = mutation({
  args: { sessionId: v.id('brokerageSessions'), expectedRevision: v.number(), requestId: v.string() },
  returns: v.object({ session: brokerageSessionView, serverNow: v.number(), replayed: v.boolean() }),
  handler: async (ctx, args) => {
    const owned = await requireOwnedBrokerageSession(ctx, args.sessionId), now = Date.now();
    validateRequestId(args.requestId);
    const existing = await ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', args.sessionId).eq('requestId', `cancel_${args.requestId}`)).unique();
    if (existing) {
      if (existing.action !== 'cancel' || existing.fromRevision !== args.expectedRevision) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return { session: publicBrokerageSession(owned), serverNow: now, replayed: true };
    }
    const reconciled = (await reconcileBrokerageSession(ctx, args.sessionId, now))!;
    if (isBrokerageTerminal(reconciled.status)) return { session: publicBrokerageSession(reconciled), serverNow: now, replayed: true };
    if (reconciled.status !== 'searching' && reconciled.status !== 'found') throw new Error('BROKERAGE_SEARCH_CANCEL_ONLY');
    await commitBrokerageTransition(ctx, { sessionId: args.sessionId, expectedRevision: args.expectedRevision,
      requestId: `cancel_${args.requestId}`, command: { kind: 'cancel' }, now });
    return { session: publicBrokerageSession((await ctx.db.get(args.sessionId))!), serverNow: now, replayed: false };
  },
});

export const reconcileScheduled = internalMutation({
  args: { sessionId: v.id('brokerageSessions') }, returns: v.null(),
  handler: async (ctx, args) => { await reconcileBrokerageSession(ctx, args.sessionId, Date.now()); return null; },
});
