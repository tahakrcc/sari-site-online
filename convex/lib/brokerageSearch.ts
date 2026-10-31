import type { Infer } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { brokeragePreferences } from './brokerageValidators';
import { brokerageDeadline, commitBrokerageTransition, isBrokerageTerminal, validateBrokerageSettings, validateBrokerageTruth } from './brokerage';
import { validateBrokerageContent } from './brokerageContent';
import { candidatePricing } from './brokeragePricing';

export type BrokeragePreferences = Infer<typeof brokeragePreferences>;
export function validSearchPreferences(p: BrokeragePreferences) {
  return Number.isSafeInteger(p.budgetMin) && Number.isSafeInteger(p.budgetMax)
    && p.budgetMin >= 0 && p.budgetMax >= p.budgetMin && p.budgetMax > 0;
}
export const preferenceFingerprint = (p: BrokeragePreferences) => JSON.stringify([p.budgetMin, p.budgetMax, p.vehicleType, p.condition]);
export function validateRequestId(id: string) {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(id)) throw new Error('BROKERAGE_INVALID_REQUEST_ID');
}
export const searchControl = (ctx: QueryCtx | MutationCtx) => ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
export const searchPlayerState = (ctx: QueryCtx | MutationCtx, playerId: Id<'players'>) => ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', playerId)).unique();

export async function validatedCandidate(ctx: QueryCtx | MutationCtx, candidate: Doc<'brokerageCandidates'>, maxTurns = 8) {
  if (candidate.pricing) {
    const prices = candidatePricing(candidate.truth.referenceValue, candidate.pricing);
    if (prices.askingPrice !== candidate.claim.askingPrice || prices.floorPrice !== candidate.truth.floorPrice) throw new Error('BROKERAGE_PRICING_PROFILE_MISMATCH');
  }
  validateBrokerageTruth({ ...candidate.truth, fixedAt: candidate.createdAt }, { claim: candidate.claim, createdAt: candidate.createdAt });
  if (!Number.isSafeInteger(candidate.weight) || candidate.weight < 1 || candidate.weight > 1000) throw new Error('BROKERAGE_INVALID_CANDIDATE');
  const catalog = await ctx.db.get(candidate.catalogId);
  const content = await ctx.db.get(candidate.contentVersionId);
  if (!catalog || !catalog.model3d || catalog.model3d !== candidate.model3d || catalog.brand !== candidate.claim.brand || catalog.model !== candidate.claim.model
    || !Number.isInteger(candidate.claim.year) || candidate.claim.year < 1900 || candidate.claim.year > 2100
    || !candidate.claim.fuel.trim() || !candidate.claim.transmission.trim()) throw new Error('BROKERAGE_INVALID_CATALOG');
  // Scope is cars/SUVs only; do not silently admit boats/motorcycles by name.
  const category = catalog.category.toLocaleLowerCase('tr-TR');
  const body = catalog.bodyType.toLocaleLowerCase('tr-TR');
  const suv = category === 'suv' || body.includes('suv') || body.includes('crossover');
  const car = ['otomobil', 'automobile', 'car', 'suv', 'elektrikli otomobil'].includes(category);
  if (!car || (candidate.vehicleType === 'suv') !== suv) throw new Error('BROKERAGE_INVALID_VEHICLE_TYPE');
  if (!content || content.status !== 'published' || content.publishedAt === undefined || !content.content
    || validateBrokerageContent(content.content, maxTurns).length) throw new Error('BROKERAGE_INVALID_CONTENT');
  if (candidate.truth.honesty < content.content.honestyMin || candidate.truth.honesty > content.content.honestyMax
    || candidate.truth.patience < content.content.patienceMin || candidate.truth.patience > content.content.patienceMax) throw new Error('BROKERAGE_INVALID_PERSONALITY');
  const sceneId = content.content.sceneStorageId;
  const scene = sceneId ? await ctx.db.system.get(sceneId) : null;
  if (!scene || !['image/jpeg', 'image/png', 'image/webp'].includes(scene.contentType ?? '') || scene.size <= 0 || scene.size > 10 * 1024 * 1024) throw new Error('BROKERAGE_INVALID_SCENE');
  return { candidate, content, vehicleMetadata: { category: catalog.category, bodyType: catalog.bodyType } };
}

export async function validatedSearchConfiguration(ctx: QueryCtx | MutationCtx, control: Pick<Doc<'brokerageSearchControl'>, 'candidateIds' | 'settingsVersionId'>) {
  if (control.candidateIds.length > 40 || new Set(control.candidateIds).size !== control.candidateIds.length) throw new Error('BROKERAGE_INVALID_POOL');
  const settings = await ctx.db.get(control.settingsVersionId);
  if (!settings || settings.status !== 'published' || settings.publishedAt === undefined) throw new Error('BROKERAGE_UNPUBLISHED_SETTINGS');
  validateBrokerageSettings(settings.settings);
  // Operational bound also prevents impossible scheduler dates. Not an economy rebalance.
  if (settings.settings.searchMaxMs > 86_400_000 || settings.settings.opportunityMs > 7 * 86_400_000
    || settings.settings.cooldownMs > 86_400_000 || settings.settings.conversationMs > settings.settings.opportunityMs) throw new Error('BROKERAGE_INVALID_SEARCH_TIMING');
  const candidates = [];
  for (const id of control.candidateIds) {
    const candidate = await ctx.db.get(id);
    if (!candidate) throw new Error('BROKERAGE_MISSING_CANDIDATE');
    candidates.push(await validatedCandidate(ctx, candidate, settings.settings.maxTurns));
  }
  return { settings, candidates };
}

// No clock argument is exposed to clients. Callers are server mutations/jobs.
export async function reconcileBrokerageSession(ctx: MutationCtx, sessionId: Id<'brokerageSessions'>, now: number) {
  let session = await ctx.db.get(sessionId);
  if (!session || isBrokerageTerminal(session.status)) return session;
  const state = await searchPlayerState(ctx, session.playerId);
  if (!state || state.activeSessionId !== sessionId) return session;
  const deadline = brokerageDeadline(session);
  if (now >= deadline) {
    await commitBrokerageTransition(ctx, { sessionId, expectedRevision: session.revision,
      requestId: `sys_expire_${session.revision}`, command: { kind: 'expire' }, now: deadline });
  } else if (session.status === 'searching' && now >= session.searchReadyAt) {
    await commitBrokerageTransition(ctx, { sessionId, expectedRevision: session.revision,
      requestId: `sys_found_${session.revision}`, command: { kind: 'found' }, now });
  } else return session;
  session = await ctx.db.get(sessionId);
  return session;
}
