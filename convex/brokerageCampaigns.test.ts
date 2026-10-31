import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from './_generated/dataModel';
import type * as brokerage from './brokerage';
import type * as admin from './brokerageSearchAdmin';
import schema from './schema';
import type * as campaigns from './brokerageCampaignAdmin';
import type * as purchases from './brokeragePurchases';
import { commitBrokerageTransition } from './lib/brokerage';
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


type CampaignApi = ApiFromModules<{ brokerageCampaignAdmin: typeof campaigns }>['brokerageCampaignAdmin'];
function cm<K extends 'saveDraft' | 'publish' | 'disable'>(name: K) {
  return makeFunctionReference<'mutation', FunctionArgs<CampaignApi[K]>, FunctionReturnType<CampaignApi[K]>>(`brokerageCampaignAdmin:${name}`);
}
async function campaign(f: Awaited<ReturnType<typeof fixture>>, options: Partial<{ startsAt: number; endsAt: number; priority: number; name: string; candidateIds: Id<'brokerageCandidates'>[] }> = {}) {
  const draft = await f.adminClient.mutation(cm('saveDraft'), { expectedRevision: 0, name: 'Akşam fırsatları', startsAt: NOW + 10000,
    endsAt: NOW + 300000, priority: 1, candidateIds: [], ...options });
  return f.adminClient.mutation(cm('publish'), { id: draft.id, expectedRevision: draft.revision });
}

test.each([9999, 10000, 299999, 300000])('campaign half-open window at offset %s', async offset => {
  const f = await fixture(); await campaign(f); vi.setSystemTime(NOW + offset);
  const result = await start(f);
  expect(!!result.session.special).toBe(offset >= 10000 && offset < 300000);
});
test('priority winner exhausted falls back to normal; finding consumes once not starting', async () => {
  const f = await fixture(); await campaign(f, { priority: 1, name: 'Low' }); const high = await campaign(f, { priority: 5, name: 'High' });
  vi.setSystemTime(NOW + 10000);
  const first = await start(f);
  expect(first.session.special?.name).toBe('High');
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(0);
  vi.setSystemTime(first.session.searchReadyAt);
  await Promise.all([f.player.mutation(mq('resume'), { sessionId: first.session.sessionId }), f.player.mutation(mq('resume'), { sessionId: first.session.sessionId })]);
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(1);
  expect(await f.t.run(ctx => ctx.db.get(high.id))).toMatchObject({ startedCount: 1, foundCount: 1 });
  await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 1, requestId: 'cancel_after_found' });
  vi.setSystemTime(Date.now() + 60000);
  expect((await start(f, 'second_search')).session.special).toBeUndefined();
});
test('two devices start one special encounter and purchase counters increment once', async () => {
  const f = await fixture(), c = await campaign(f); vi.setSystemTime(NOW + 10000);
  const [a, b] = await Promise.all([start(f, 'device_one_start'), start(f, 'device_two_start')]);
  expect(a.session.sessionId).toBe(b.session.sessionId);
  vi.setSystemTime(a.session.searchReadyAt);
  await f.player.mutation(mq('resume'), { sessionId: a.session.sessionId });
  await f.t.run(ctx => ctx.db.patch(a.session.sessionId, { status: 'agreed', revision: 2, acceptedPrice: 710000, conversationExpiresAt: Date.now() + 600000 }));
  type P = ApiFromModules<{ brokeragePurchases: typeof purchases }>['brokeragePurchases']['purchase'];
  const buy = makeFunctionReference<'mutation', FunctionArgs<P>, FunctionReturnType<P>>('brokeragePurchases:purchase');
  const request = { sessionId: a.session.sessionId, expectedRevision: 2, quotedPrice: 710000, requestId: 'purchase_campaign', confirmed: true as const };
  await f.player.mutation(buy, request); await f.player.mutation(buy, request);
  expect(await f.t.run(ctx => ctx.db.get(c.id))).toMatchObject({ startedCount: 1, foundCount: 1, purchasedCount: 1 });
  const rows = await f.t.run(ctx => ctx.db.query('brokerageSessionSecrets').collect());
  expect(rows[0]).toMatchObject(truth);
});
test('cancel before ready does not consume; disable/end never rerolls fixed result', async () => {
  const f = await fixture(), c = await campaign(f); vi.setSystemTime(NOW + 10000);
  const first = await start(f);
  await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'cancel_before_found' });
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(0);
  vi.setSystemTime(Date.now() + 60000);
  const second = await start(f, 'second_search');
  await f.adminClient.mutation(cm('disable'), { id: c.id, expectedRevision: c.revision });
  vi.setSystemTime(NOW + 310000);
  const found = await f.player.mutation(mq('resume'), { sessionId: second.session.sessionId });
  expect(found.session).toMatchObject({ status: 'found', special: { name: c.name }, claim: { askingPrice: 760000 } });
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(1);
});
test('technical failure consumes no quota and replay creates no extra campaign starts', async () => {
  const f = await fixture(), c = await campaign(f); vi.setSystemTime(NOW + 10000);
  const first = await start(f); await start(f);
  expect(await f.t.run(ctx => ctx.db.get(c.id))).toMatchObject({ startedCount: 1, foundCount: 0 });
  await f.t.run(ctx => commitBrokerageTransition(ctx, { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'technical_failure',
    command: { kind: 'technical_error' }, now: Date.now() }));
  expect((await start(f, 'retry_after_failure')).session.special?.name).toBe(c.name);
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(0);
});
test('tie breaks earlier start then stable ID; users have independent quotas', async () => {
  const f = await fixture();
  const later = await campaign(f, { startsAt: NOW + 11000 });
  const earlier = await campaign(f);
  const same = await campaign(f);
  vi.setSystemTime(NOW + 12000);
  const expected = [earlier.id, same.id].sort((a,b) => String(a).localeCompare(String(b), 'en'))[0];
  const result = await start(f);
  expect((await f.t.run(ctx => ctx.db.get(result.session.sessionId)))!.campaignId).toBe(expected);
  expect(expected).not.toBe(later.id);
  vi.setSystemTime(result.session.searchReadyAt);
  await f.player.mutation(mq('resume'), { sessionId: result.session.sessionId });
  const other = f.t.withIdentity({ subject: f.ids.other.userId });
  const otherResult = await other.mutation(mq('start'), { requestId: 'other_campaign', preferences });
  expect(otherResult.ok && otherResult.session.special).toBeTruthy();
});
test('special pool can contain damaged vehicles; defaults retain same hidden risk', async () => {
  const f = await fixture();
  const bad = await f.adminClient.mutation(am('addCandidate'), { ...f.candidateArgs, condition: 'needs_work',
    truth: { ...truth, currentDamageClass: 'total_loss', damagedParts: ['hood'], repairCost: 200000 } });
  await campaign(f, { candidateIds: [bad] }); vi.setSystemTime(NOW + 10000);
  const result = await start(f);
  const secret = await f.t.run(ctx => ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', result.session.sessionId)).unique());
  expect(secret?.currentDamageClass).toBe('total_loss');
  expect(JSON.stringify(result)).not.toMatch(/total_loss|floorPrice|referenceValue/);
});
test('nonmatching special pool falls back without consuming campaign quota', async () => {
  const f = await fixture();
  const costly = await f.adminClient.mutation(am('addCandidate'), { ...f.candidateArgs, claim: { ...f.candidateArgs.claim, askingPrice: 2000000 } });
  await campaign(f, { candidateIds: [costly] }); vi.setSystemTime(NOW + 10000);
  expect((await start(f)).session.special).toBeUndefined();
});
test('admin enforcement, validation, immutable published schedules and bounded reports', async () => {
  const f = await fixture();
  const input = { expectedRevision: 0, name: 'A', startsAt: NOW + 10000, endsAt: NOW + 20000, priority: 1, candidateIds: [] };
  await expect(f.player.mutation(cm('saveDraft'), input)).rejects.toThrow();
  for (const patch of [{ endsAt: NOW }, { priority: 1.5 }, { name: '' }, { candidateIds: [f.candidateId, f.candidateId] }]) {
    await expect(f.adminClient.mutation(cm('saveDraft'), { ...input, ...patch })).rejects.toThrow();
  }
  const c = await campaign(f);
  await expect(f.adminClient.mutation(cm('saveDraft'), { ...input, id: c.id, expectedRevision: c.revision })).rejects.toThrow('IMMUTABLE');
  await expect(f.adminClient.mutation(cm('disable'), { id: c.id, expectedRevision: 0 })).rejects.toThrow('STALE');
  const list = makeFunctionReference<'query', FunctionArgs<CampaignApi['list']>, FunctionReturnType<CampaignApi['list']>>('brokerageCampaignAdmin:list');
  await expect(f.player.query(list, { paginationOpts: { cursor: null, numItems: 10 } })).rejects.toThrow();
  await expect(f.adminClient.query(list, { paginationOpts: { cursor: null, numItems: 101 } })).rejects.toThrow('PAGE_LIMIT');
  expect((await f.adminClient.query(list, { paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(1);
});
test('past publication fails and preview identifies invalid pool without mutation', async () => {
  const f = await fixture();
  const d = await f.adminClient.mutation(cm('saveDraft'), { expectedRevision: 0, name: 'Past', startsAt: NOW - 100, endsAt: NOW + 10000, priority: 0, candidateIds: [] });
  await expect(f.adminClient.mutation(cm('publish'), { id: d.id, expectedRevision: 0 })).rejects.toThrow('CAMPAIGN_TIME');
  const preview = makeFunctionReference<'query', FunctionArgs<CampaignApi['preview']>, FunctionReturnType<CampaignApi['preview']>>('brokerageCampaignAdmin:preview');
  expect(await f.adminClient.query(preview, { id: d.id })).toMatchObject({ valid: false, inheritsNormalRisk: true });
  expect((await f.t.run(ctx => ctx.db.get(d.id)))!.status).toBe('draft');
});
test('window boundary job is monotonic and does not consume quota', async () => {
  const f = await fixture(), c = await campaign(f);
  const tick = makeFunctionReference<'mutation', FunctionArgs<CampaignApi['refreshBoundary']>, FunctionReturnType<CampaignApi['refreshBoundary']>>('brokerageCampaignAdmin:refreshBoundary');
  await f.t.mutation(tick, { id: c.id, at: c.startsAt });
  expect((await f.t.run(ctx => ctx.db.get(c.id)))!.clockTickAt).toBeUndefined();
  vi.setSystemTime(c.endsAt);
  await f.t.mutation(tick, { id: c.id, at: c.endsAt }); await f.t.mutation(tick, { id: c.id, at: c.startsAt });
  expect((await f.t.run(ctx => ctx.db.get(c.id)))!.clockTickAt).toBe(c.endsAt);
  expect(await f.t.run(ctx => ctx.db.query('brokerageCampaignClaims').collect())).toHaveLength(0);
});
test('published start/end jobs invalidate current campaign documents at both boundaries', async () => {
  const f = await fixture(), c = await campaign(f);
  const jobs = await f.t.run(ctx => ctx.db.system.query('_scheduled_functions').collect());
  expect(jobs.filter(j => j.name === 'brokerageCampaignAdmin:refreshBoundary').map(j => j.args[0])).toEqual([
    { id: c.id, at: c.startsAt }, { id: c.id, at: c.endsAt },
  ]);
  expect((await f.player.query(current, {})).specialWindow).toBeUndefined();
  const tick = makeFunctionReference<'mutation', FunctionArgs<CampaignApi['refreshBoundary']>, FunctionReturnType<CampaignApi['refreshBoundary']>>('brokerageCampaignAdmin:refreshBoundary');
  vi.setSystemTime(c.startsAt); await f.t.mutation(tick, { id: c.id, at: c.startsAt });
  expect((await f.t.run(ctx => ctx.db.get(c.id)))!.clockTickAt).toBe(c.startsAt);
  expect((await f.player.query(current, {})).specialWindow).toMatchObject({ name: c.name, startsAt: c.startsAt, endsAt: c.endsAt });
  vi.setSystemTime(c.endsAt); await f.t.mutation(tick, { id: c.id, at: c.endsAt });
  expect((await f.t.run(ctx => ctx.db.get(c.id)))!.clockTickAt).toBe(c.endsAt);
  expect((await f.player.query(current, {})).specialWindow).toBeUndefined();
});

