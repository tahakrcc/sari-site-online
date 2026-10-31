import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from './_generated/dataModel';
import type * as brokerage from './brokerage';
import type * as admin from './brokerageSearchAdmin';
import schema from './schema';
import type * as notifications from './brokerageNotifications';
import * as notifyModule from './lib/notify';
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


type N = ApiFromModules<{ brokerageNotifications: typeof notifications }>['brokerageNotifications']['deliver'];
const deliver = makeFunctionReference<'mutation', FunctionArgs<N>, FunctionReturnType<N>>('brokerageNotifications:deliver');
const history = makeFunctionReference<'query', FunctionArgs<Api['brokerage']['history']>, FunctionReturnType<Api['brokerage']['history']>>('brokerage:history');
async function found(f: Awaited<ReturnType<typeof fixture>>) {
  const s = await start(f); vi.setSystemTime(s.session.searchReadyAt);
  await f.player.mutation(mq('resume'), { sessionId: s.session.sessionId });
  const outbox = (await f.t.run(ctx => ctx.db.query('brokerageNotificationOutbox').first()))!;
  return { s, outbox };
}
test('found creates one private routed notification; duplicates do not deliver twice', async () => {
  const f = await fixture(), { s, outbox } = await found(f);
  await f.player.mutation(mq('resume'), { sessionId: s.session.sessionId });
  await f.t.mutation(deliver, { id: outbox._id }); await f.t.mutation(deliver, { id: outbox._id });
  const rows = await f.t.run(ctx => ctx.db.query('notifications').collect());
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ playerId: f.ids.player.playerId, type: 'brokerage_found', targetPath: `/brokerage?sessionId=${s.session.sessionId}` });
  expect(JSON.stringify(rows)).not.toMatch(/248000|680000|610000|total_loss|floorPrice|referenceValue/);
  expect(await f.t.run(ctx => ctx.db.query('brokerageNotificationOutbox').collect())).toHaveLength(1);
});
test.each(['cancelled', 'expired', 'negotiating', 'deleted'] as const)('outbox suppresses stale %s opportunity', async kind => {
  const f = await fixture(), { s, outbox } = await found(f);
  if (kind === 'expired') vi.setSystemTime(s.session.opportunityExpiresAt);
  else await f.t.run(async ctx => {
    if (kind === 'deleted') await ctx.db.patch(f.ids.player.playerId, { accountStatus: 'deletion_pending' });
    else await ctx.db.patch(s.session.sessionId, { status: kind });
  });
  await f.t.mutation(deliver, { id: outbox._id });
  expect(await f.t.run(ctx => ctx.db.query('notifications').collect())).toHaveLength(0);
  expect((await f.t.run(ctx => ctx.db.get(outbox._id)))!.status).toBe('skipped');
});
test('notification failure cannot roll back found, retry remains deduplicated', async () => {
  const f = await fixture(), { s, outbox } = await found(f);
  const spy = vi.spyOn(notifyModule, 'notify').mockRejectedValueOnce(new Error('injected failure'));
  await expect(f.t.mutation(deliver, { id: outbox._id })).rejects.toThrow('injected'); spy.mockRestore();
  expect((await f.t.run(ctx => ctx.db.get(s.session.sessionId)))!.status).toBe('found');
  expect((await f.t.run(ctx => ctx.db.get(outbox._id)))!.status).toBe('pending');
  await f.t.mutation(deliver, { id: outbox._id });
  expect(await f.t.run(ctx => ctx.db.query('notifications').collect())).toHaveLength(1);
});
test('registered-device push is only scheduled with safe routing data, never sent by this test', async () => {
  const f = await fixture(), { s, outbox } = await found(f);
  await f.t.run(ctx => ctx.db.insert('pushTokenRegistrations', { playerId: f.ids.player.playerId, token: 'ExponentPushToken[local_test_only_123]', createdAt: NOW, updatedAt: NOW }));
  await f.t.mutation(deliver, { id: outbox._id });
  const jobs = await f.t.run(ctx => ctx.db.system.query('_scheduled_functions').collect());
  const pushes = jobs.filter(job => job.name === 'push:deliver');
  expect(pushes).toHaveLength(1);
  expect(pushes[0].args[0]).toMatchObject({ data: { type: 'brokerage_found', brokerageSessionId: s.session.sessionId, url: `/brokerage?sessionId=${s.session.sessionId}` } });
  expect(JSON.stringify(pushes)).not.toMatch(/248000|680000|610000|total_loss|floorPrice/);
});
test('cancelled search never enqueues; owner history is paginated and secret-free', async () => {
  const f = await fixture();
  for (let index = 0; index < 3; index++) {
    const s = await start(f, `search_history_${index}`);
    await f.player.mutation(mq('cancel'), { sessionId: s.session.sessionId, expectedRevision: 0, requestId: `cancel_history_${index}` });
    vi.setSystemTime(Date.now() + 60000);
  }
  expect(await f.t.run(ctx => ctx.db.query('brokerageNotificationOutbox').collect())).toHaveLength(0);
  const one = await f.player.query(history, { paginationOpts: { numItems: 1, cursor: null } });
  const two = await f.player.query(history, { paginationOpts: { numItems: 1, cursor: one.continueCursor } });
  expect(one.page).toHaveLength(1); expect(two.page).toHaveLength(1);
  expect(one.page[0].session.sessionId).not.toBe(two.page[0].session.sessionId);
  expect(one.page[0]).toMatchObject({ session: { status: 'cancelled', claim: null }, purchase: null });
  expect(JSON.stringify(one)).not.toMatch(/248000|680000|610000|total_loss|floorPrice|referenceValue/);
  const other = f.t.withIdentity({ subject: f.ids.other.userId });
  expect((await other.query(history, { paginationOpts: { numItems: 10, cursor: null } })).page).toHaveLength(0);
  await expect(f.player.query(history, { paginationOpts: { numItems: 51, cursor: null } })).rejects.toThrow('PAGE_LIMIT');
});

