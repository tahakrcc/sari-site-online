import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from './_generated/dataModel';
import type * as brokerage from './brokerage';
import type * as admin from './brokerageSearchAdmin';
import schema from './schema';
import type * as negotiation from './brokerageNegotiation';
import type * as inspection from './brokerageInspections';
import type * as purchases from './brokeragePurchases';
import { marketFee, settleDirectSale } from './lib/trade';
import { candidatePricing } from './lib/brokeragePricing';
import { advanceDialogueNegotiation, brokeragePersonalityTemplate, PERSONALITY_APPROACH, requiredOffer } from './lib/brokerageNegotiation';
import { modules } from './test.setup';
import { DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS } from './lib/brokerage';
import { DEFAULT_BROKERAGE_CONTENT } from './lib/brokerageContent';

type Api = ApiFromModules<{ brokerage: typeof brokerage; brokerageSearchAdmin: typeof admin }>;
function mq<K extends 'start' | 'resume' | 'cancel' | 'reconcileScheduled'>(name: K) {
  return makeFunctionReference<'mutation', FunctionArgs<Api['brokerage'][K]>, FunctionReturnType<Api['brokerage'][K]>>(`brokerage:${name}`);
}
function am<K extends 'addCandidate' | 'saveControl'>(name: K) {
  return makeFunctionReference<'mutation', FunctionArgs<Api['brokerageSearchAdmin'][K]>, FunctionReturnType<Api['brokerageSearchAdmin'][K]>>(`brokerageSearchAdmin:${name}`);
}
const current = makeFunctionReference<'query', {}, FunctionReturnType<Api['brokerage']['current']>>('brokerage:current');
const NOW = 1_800_000_000_000;
const preferences = { budgetMin: 0, budgetMax: 1_000_000, vehicleType: 'any' as const, condition: 'mixed' as const };
const truth = { floorPrice: 610_000, referenceValue: 680_000, honesty: 30, patience: 70,
  trueMileage: 248_000, currentDamageClass: 'none' as const, worstHistoricalDamageClass: 'total_loss' as const,
  hasTotalLossHistory: true, structuralCondition: 'repaired' as const, airbagCondition: 'replaced' as const,
  enginePercent: 80, transmissionPercent: 90, bodyPercent: 95, paintedParts: [], replacedParts: ['hood'], damagedParts: [], repairCost: 0 };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

async function fixture(enabled = true) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const makePlayer = async (role: 'admin' | 'player', name: string) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', { userId, role, displayName: name, username: name, avatarInitials: 'AA', city: 'İstanbul', balance: 1_000_000,
        xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
        totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW });
      return { userId, playerId };
    };
    const admin = await makePlayer('admin', 'admin'), player = await makePlayer('player', 'player'), other = await makePlayer('player', 'other');
    const authSessionId = await ctx.db.insert('authSessions', { userId: admin.userId, expirationTime: NOW + 10 * 86_400_000 });
    await ctx.db.insert('adminWebSessions', { playerId: admin.playerId, authSessionId, verifiedAt: NOW, verifiedUntil: NOW + 10 * 86_400_000 });
    const sceneStorageId = await ctx.storage.store(new Blob(['fixture image'], { type: 'image/png' }));
    await (ctx.db as unknown as { patch(id: Id<'_storage'>, fields: { contentType: string }): Promise<void> }).patch(sceneStorageId, { contentType: 'image/png' });
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', { version: 1, status: 'published', publishedAt: NOW,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS, searchMinMs: 60_000, searchMaxMs: 60_000 }, createdAt: NOW, createdBy: admin.playerId });
    const contentVersionId = await ctx.db.insert('brokerageContentVersions', { key: 'murat', version: 1, status: 'published', publishedAt: NOW,
      npcName: 'Murat', locationName: 'Sanayi', content: { ...DEFAULT_BROKERAGE_CONTENT, sceneStorageId }, createdAt: NOW, createdBy: admin.playerId });
    const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Pejo', model: '301', model3d: 'pejo-301', category: 'Otomobil', bodyType: 'Sedan',
      defaultFuel: 'Dizel', defaultTransmission: 'Manuel', baseMarketValue: 800_000, yearsData: [{ year: 2017, marketValue: 800_000 }], createdAt: NOW });
    return { admin, player, other, authSessionId, settingsVersionId, contentVersionId, catalogId };
  });
  const adminClient = t.withIdentity({ subject: `${ids.admin.userId}|${ids.authSessionId}` });
  const player = t.withIdentity({ subject: ids.player.userId });
  const candidateArgs = { contentVersionId: ids.contentVersionId, catalogId: ids.catalogId, vehicleType: 'car' as const, condition: 'normal' as const,
    claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148_000, fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760_000 }, truth, weight: 1 };
  const candidateId = await adminClient.mutation(am('addCandidate'), candidateArgs);
  if (enabled) await adminClient.mutation(am('saveControl'), { expectedRevision: 0, enabled: true, pauseNewSearches: false, settingsVersionId: ids.settingsVersionId, candidateIds: [candidateId] });
  return { t, ids, player, adminClient, candidateId, candidateArgs };
}
async function start(f: Awaited<ReturnType<typeof fixture>>, requestId = 'start_0001') {
  const result = await f.player.mutation(mq('start'), { requestId, preferences });
  if (!result.ok) throw new Error(result.reason);
  return result;
}


type Extra = ApiFromModules<{ brokerageNegotiation: typeof negotiation; brokerageInspections: typeof inspection }>;
type PurchaseApi = ApiFromModules<{ brokeragePurchases: typeof purchases }>['brokeragePurchases'];
const purchase = makeFunctionReference<'mutation', FunctionArgs<PurchaseApi['purchase']>, FunctionReturnType<PurchaseApi['purchase']>>('brokeragePurchases:purchase');
const readiness = makeFunctionReference<'query', FunctionArgs<PurchaseApi['readiness']>, FunctionReturnType<PurchaseApi['readiness']>>('brokeragePurchases:readiness');
const begin = makeFunctionReference<'mutation', FunctionArgs<Extra['brokerageNegotiation']['beginConversation']>, FunctionReturnType<Extra['brokerageNegotiation']['beginConversation']>>('brokerageNegotiation:beginConversation');
const choice = makeFunctionReference<'mutation', FunctionArgs<Extra['brokerageNegotiation']['selectChoice']>, FunctionReturnType<Extra['brokerageNegotiation']['selectChoice']>>('brokerageNegotiation:selectChoice');
const offer = makeFunctionReference<'mutation', FunctionArgs<Extra['brokerageNegotiation']['offer']>, FunctionReturnType<Extra['brokerageNegotiation']['offer']>>('brokerageNegotiation:offer');
const inspect = makeFunctionReference<'mutation', FunctionArgs<Extra['brokerageInspections']['start']>, FunctionReturnType<Extra['brokerageInspections']['start']>>('brokerageInspections:start');
const finishInspection = makeFunctionReference<'mutation', FunctionArgs<Extra['brokerageInspections']['resume']>, FunctionReturnType<Extra['brokerageInspections']['resume']>>('brokerageInspections:resume');
const pricing = { version: 'checked_margin_v1' as const, askPositionBps: 5000, floorPositionBps: 5000 };

test.each(Object.keys(PERSONALITY_APPROACH).flatMap(personality => [1,10].map(level => [personality,level] as const)))('real authoring→inspection→evidence→offer %s level%d', async (personality,level) => {
  const f = await fixture();
  const contentVersionId = await f.t.run(async ctx => {
    const original = (await ctx.db.get(f.ids.contentVersionId))!;
    const content = { ...brokeragePersonalityTemplate(personality as keyof typeof PERSONALITY_APPROACH), sceneStorageId: original.content!.sceneStorageId };
    return ctx.db.insert('brokerageContentVersions', { key: personality, version: 1, status: 'published', publishedAt: NOW, npcName: content.npcName,
      locationName: content.locationName, content, createdAt: NOW, createdBy: f.ids.admin.playerId });
  });
  const id = await f.adminClient.mutation(am('addCandidate'), { ...f.candidateArgs, contentVersionId, pricing });
  const candidate = (await f.t.run(ctx => ctx.db.get(id)))!;
  const expected = candidatePricing(truth.referenceValue, pricing);
  expect(candidate.claim.askingPrice).toBe(expected.askingPrice); expect(candidate.truth.floorPrice).toBe(expected.floorPrice);
  expect((await f.t.run(ctx => ctx.db.get(f.candidateId)))!.claim.askingPrice).toBe(760000);
  await f.adminClient.mutation(am('saveControl'), { expectedRevision: 1, enabled: true, pauseNewSearches: false, settingsVersionId: f.ids.settingsVersionId, candidateIds: [id] });
  const started = await start(f); vi.setSystemTime(started.session.searchReadyAt);
  await f.player.mutation(mq('resume'), { sessionId: started.session.sessionId });
  await f.t.run(async ctx => {
    const state = (await ctx.db.query('brokeragePlayers').first())!;
    await ctx.db.patch(state._id, { skills: Object.fromEntries(Object.keys(INITIAL_BROKERAGE_SKILLS).map(k => [k,level])) as typeof INITIAL_BROKERAGE_SKILLS });
  });
  const sessionId = started.session.sessionId;
  let s = (await f.player.mutation(begin, { sessionId, expectedRevision: 1, requestId: 'begin_pricing' })).session;
  s = (await f.player.mutation(choice, { sessionId, expectedRevision: s.revision, requestId: 'direct_pricing', choiceId: 'direct' })).session;
  await expect(f.player.mutation(choice, { sessionId, expectedRevision: s.revision, requestId: 'evidence_without_report', choiceId: 'explain' })).rejects.toThrow('FACT_REQUIRED');
  const checking = await f.player.mutation(inspect, { sessionId, expectedRevision: s.revision, requestId: 'inspect_pricing', kind: 'comprehensive', quotedFee: 10000, confirmed: true });
  vi.setSystemTime(checking.inspection!.readyAt);
  s = (await f.player.mutation(finishInspection, { sessionId, kind: 'comprehensive' })).session;
  const evidenceArgs = { sessionId, expectedRevision: s.revision, requestId: 'evidence_with_report', choiceId: 'explain' };
  s = (await f.player.mutation(choice, evidenceArgs)).session;
  await f.player.mutation(choice, evidenceArgs);
  s = (await f.player.mutation(choice, { sessionId, expectedRevision: s.revision, requestId: 'patient_pricing', choiceId: 'patient' })).session;
  const secret = (await f.t.run(ctx => ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', sessionId)).unique()))!;
  expect(secret.negotiation!.tactics.filter(t => t === 'verified_report')).toHaveLength(1);
  expect(secret.negotiation!.concession).toBeGreaterThanOrEqual(25); expect(secret.negotiation!.concession).toBeLessThanOrEqual(30);
  expect((await f.t.run(ctx => ctx.db.get(sessionId)))!.pricingProfile).toBe('checked_margin_v1');
  const threshold = requiredOffer(expected.askingPrice, expected.floorPrice, level, secret.negotiation!.concession, secret.negotiation!.trust, personality as keyof typeof PERSONALITY_APPROACH);
  const counter = await f.player.mutation(offer, { sessionId, expectedRevision: s.revision, requestId: 'low_pricing_offer', amount: 1 });
  expect(counter.session.conversation!.counterPrice).toBe(threshold);
  const agreed = await f.player.mutation(offer, { sessionId, expectedRevision: counter.session.revision, requestId: 'accept_pricing_offer', amount: threshold });
  expect(agreed.session.status).toBe('agreed');
  expect(threshold).toBeGreaterThanOrEqual(expected.floorPrice);
  expect((await f.t.run(ctx => ctx.db.get(f.ids.player.playerId)))!.purchaseCount).toBe(0);
  const bought = await f.player.mutation(purchase, { sessionId, expectedRevision: agreed.session.revision, quotedPrice: threshold, requestId: 'priced_purchase', confirmed: true });
  expect(bought.receipt).toMatchObject({ price: threshold, inspectionFees: 10000 });
  await f.t.run(async ctx => {
    const seller = (await ctx.db.get(f.ids.player.playerId))!, buyer = (await ctx.db.get(f.ids.other.playerId))!;
    const vehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', bought.receipt.vehicleGameId)).unique())!;
    await settleDirectSale(ctx, { buyer, seller, vehicle, price: truth.referenceValue, source: 'direct' });
  });
  expect((await f.player.query(readiness, { sessionId })).receipt!.netProfit).toBe(truth.referenceValue - marketFee(truth.referenceValue) - threshold - 10000);
});
test('profile limits and one-time verified evidence cannot be replayed', () => {
  expect(candidatePricing(1000000, { ...pricing, askPositionBps: 0, floorPositionBps: 10000 })).toEqual({ askingPrice: 1000000, floorPrice: 830000 });
  expect(candidatePricing(1000000, { ...pricing, askPositionBps: 10000, floorPositionBps: 0 })).toEqual({ askingPrice: 1060000, floorPrice: 750000 });
  for (const askPositionBps of [-1, .5, 10001, Infinity]) expect(() => candidatePricing(1000000, { ...pricing, askPositionBps })).toThrow();
  const initial = { trust: 50, patience: 100, concession: 0, tactics: [] as string[] };
  const input = { sessionId: 'proof', turn: 0, persuasion: 1, personality: 'experienced' as const, approach: 'evidence', verifiedEvidence: true };
  const first = advanceDialogueNegotiation(initial, input), repeated = advanceDialogueNegotiation(first, { ...input, turn: 1 });
  expect(repeated.concession).toBe(first.concession);
});

test('pricing is admin-only and a mismatched stored profile cannot enter an active pool', async () => {
  const f = await fixture();
  const quote = makeFunctionReference<'query', FunctionArgs<Api['brokerageSearchAdmin']['pricingQuote']>, FunctionReturnType<Api['brokerageSearchAdmin']['pricingQuote']>>('brokerageSearchAdmin:pricingQuote');
  await expect(f.player.query(quote, { referenceValue: 680000, pricing })).rejects.toThrow();
  const prices = await f.adminClient.query(quote, { referenceValue: 680000, pricing });
  expect(prices).toMatchObject(candidatePricing(680000, pricing));
  const id = await f.adminClient.mutation(am('addCandidate'), { ...f.candidateArgs, pricing });
  await f.t.run(async ctx => {
    const candidate = (await ctx.db.get(id))!;
    await ctx.db.patch(id, { claim: { ...candidate.claim, askingPrice: candidate.claim.askingPrice + 1 } });
  });
  await expect(f.adminClient.mutation(am('saveControl'), { expectedRevision: 1, enabled: true, pauseNewSearches: false,
    settingsVersionId: f.ids.settingsVersionId, candidateIds: [id] })).rejects.toThrow('BROKERAGE_PRICING_PROFILE_MISMATCH');
});

