import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type * as purchases from './brokeragePurchases';
import type * as brokerageModule from './brokerage';
import { api } from './_generated/api';
import * as trade from './lib/trade';
import schema from './schema';
import { modules } from './test.setup';
import { attachBrokerageSession, commitBrokerageTransition, DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS } from './lib/brokerage';
import { brokeragePersonalityTemplate, PERSONALITY_APPROACH, requiredOffer } from './lib/brokerageNegotiation';
import { DEFAULT_BROKERAGE_CONTENT, validateBrokerageContent } from './lib/brokerageContent';
import { brokerageInspectionApi } from '../shared/brokerageInspectionApi';
import { projectInspection } from './lib/brokerageInspection';
import { brokerageDay } from './lib/brokerageDailyLimits';

type Api = ApiFromModules<{ brokeragePurchases: typeof purchases }>['brokeragePurchases'];
const purchase = makeFunctionReference<'mutation', FunctionArgs<Api['purchase']>, FunctionReturnType<Api['purchase']>>('brokeragePurchases:purchase');
const readiness = makeFunctionReference<'query', FunctionArgs<Api['readiness']>, FunctionReturnType<Api['readiness']>>('brokeragePurchases:readiness');
const NOW = 1_800_000_000_000;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW + 60_000); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

async function fixture(personality: keyof typeof PERSONALITY_APPROACH = 'experienced') {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {}), otherUserId = await ctx.db.insert('users', {});
    const base = { role: 'player' as const, displayName: 'Simsar', username: 'simsar', avatarInitials: 'SS', city: 'İstanbul', balance: 1_000_000,
      xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW };
    const playerId = await ctx.db.insert('players', { ...base, userId });
    await ctx.db.insert('players', { ...base, userId: otherUserId, username: 'other' });
    const content = brokeragePersonalityTemplate(personality);
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', { version: 1, status: 'published', publishedAt: NOW,
      settings: DEFAULT_BROKERAGE_SETTINGS, createdAt: NOW, createdBy: playerId });
    const contentVersionId = await ctx.db.insert('brokerageContentVersions', { key: personality, version: 1, status: 'published', publishedAt: NOW,
      npcName: content.npcName, locationName: content.locationName, content, createdAt: NOW, createdBy: playerId });
    const sessionId = await ctx.db.insert('brokerageSessions', { playerId, status: 'searching', revision: 0, settingsVersionId, contentVersionId,
      settingsSnapshot: DEFAULT_BROKERAGE_SETTINGS, pool: 'normal', searchConnectionsLevel: 1, createdAt: NOW, updatedAt: NOW,
      searchReadyAt: NOW + 60_000, opportunityExpiresAt: NOW + 3_660_000, turn: 0, offerEnabled: false, inspectionStatus: 'idle',
      sellerName: content.npcName, locationName: content.locationName,
      claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148_000, fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760_000 } });
    const secretId = await ctx.db.insert('brokerageSessionSecrets', { sessionId, playerId, floorPrice: 610_000, referenceValue: 680_000,
      honesty: 30, patience: 100, trueMileage: 248_000, currentDamageClass: 'none', worstHistoricalDamageClass: 'total_loss',
      hasTotalLossHistory: true, structuralCondition: 'repaired', airbagCondition: 'replaced', enginePercent: 80, transmissionPercent: 90,
      bodyPercent: 95, paintedParts: [], replacedParts: ['hood'], damagedParts: [], repairCost: 0, fixedAt: NOW });
    await attachBrokerageSession(ctx, sessionId, NOW);
    await commitBrokerageTransition(ctx, { sessionId, expectedRevision: 0, requestId: 'found_fixture', command: { kind: 'found' }, now: NOW + 60_000 });
    await ctx.db.patch(sessionId, { status: 'agreed', revision: 3, acceptedPrice: 710_000, model3d: 'pejo-301',
      conversationExpiresAt: NOW + 660_000 });
    return { userId, otherUserId, playerId, sessionId, secretId, contentVersionId };
  });
  return { t, ...ids, owner: t.withIdentity({ subject: ids.userId }), other: t.withIdentity({ subject: ids.otherUserId }) };
}

const args = (f: Awaited<ReturnType<typeof fixture>>) => ({ sessionId: f.sessionId, expectedRevision: 3, quotedPrice: 710_000, requestId: 'purchase_first', confirmed: true as const });
test('purchased inspection is readable only by its purchaser while they own the vehicle', async () => {
  const f = await fixture();
  const report = await f.t.run(async ctx => {
    const report = projectInspection((await ctx.db.get(f.secretId))!, 'comprehensive');
    await ctx.db.insert('brokerageInspections', { sessionId: f.sessionId, playerId: f.playerId, kind: 'comprehensive',
      status: 'completed', attempt: 1, fee: 15000, chargedFee: 15000, createdAt: NOW, readyAt: NOW, completedAt: NOW, report });
    return report;
  });
  const result = await f.owner.mutation(purchase, args(f));
  const queryArgs = { vehicleGameId: result.receipt.vehicleGameId };
  expect(await f.owner.query(brokerageInspectionApi.vehicleReports, queryArgs)).toMatchObject([{ report }]);
  expect(await f.other.query(brokerageInspectionApi.vehicleReports, queryArgs)).toEqual([]);
  expect(await f.t.query(brokerageInspectionApi.vehicleReports, queryArgs)).toEqual([]);
  expect(await f.owner.query(brokerageInspectionApi.vehicleReports, { vehicleGameId: 'missing' })).toEqual([]);
  await f.t.run(async ctx => {
    const vehicle = (await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', queryArgs.vehicleGameId)).unique())!;
    const other = (await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', f.otherUserId)).unique())!;
    await ctx.db.patch(vehicle._id, { ownerId: other._id });
  });
  expect(await f.owner.query(brokerageInspectionApi.vehicleReports, queryArgs)).toEqual([]);
  expect(await f.other.query(brokerageInspectionApi.vehicleReports, queryArgs)).toEqual([]);
});
test('purchase without an inspection never reveals hidden condition through vehicle reports', async () => {
  const f = await fixture();
  const result = await f.owner.mutation(purchase, args(f));
  expect(await f.owner.query(brokerageInspectionApi.vehicleReports, { vehicleGameId: result.receipt.vehicleGameId })).toEqual([]);
});
test('atomic purchase preserves truth, progress, ownership and exact replay', async () => {
  const f = await fixture();
  const before = (await f.t.run(ctx => ctx.db.get(f.playerId)))!;
  expect(await f.owner.query(readiness, { sessionId: f.sessionId })).toMatchObject({ canPurchase: true });
  const result = await f.owner.mutation(purchase, args(f));
  expect(result.replayed).toBe(false);
  expect(await f.owner.mutation(purchase, args(f))).toEqual({ ...result, replayed: true });
  expect(await f.owner.mutation(purchase, { ...args(f), requestId: 'purchase_second' })).toEqual({ ...result, replayed: true });
  const state = await f.t.run(async ctx => ({
    player: await ctx.db.get(f.playerId), vehicles: await ctx.db.query('vehicles').collect(),
    conditions: await ctx.db.query('vehicleConditions').collect(), tx: await ctx.db.query('transactions').collect(),
    receipts: await ctx.db.query('brokeragePurchases').collect(), events: await ctx.db.query('vehicleOwnershipEvents').collect(),
    weekly: await ctx.db.query('weeklyPlayerMetrics').collect(), celebrations: await ctx.db.query('purchaseCelebrations').collect(),
    album: await ctx.db.query('vehicleAlbumEntries').collect(), ownership: await ctx.db.query('vehicleOwnershipSummaries').collect(),
  }));
  expect(state.vehicles).toHaveLength(1); expect(state.tx).toHaveLength(1); expect(state.receipts).toHaveLength(1);
  expect(state.vehicles[0]).toMatchObject({ ownerId: f.playerId, mileage: 248000, marketValue: 680000, lastSalePrice: 710000 });
  expect(state.vehicles[0].ownershipHistory.map(r => r.ownerType)).toEqual(['system', 'player']);
  expect(state.conditions[0]).toMatchObject({ permanentHistory: { worstDamageClass: 'total_loss', hasTotalLossHistory: true }, damageClass: 'none', structuralCondition: 'repaired', replacedParts: ['hood'] });
  expect(state.player).toMatchObject({ purchaseCount: 1, totalTradeVolume: 710000, totalProfit: before.totalProfit });
  expect(state.player!.balance).toBeLessThan(before.balance); expect(state.player!.xp).toBeGreaterThan(before.xp);
  expect(state.tx[0]).toMatchObject({ source: 'brokerage', sellerType: 'system' });
  expect(state.events.length).toBeGreaterThan(0); expect(state.weekly[0].buyCount).toBe(1); expect(state.celebrations).toHaveLength(1);
  expect(state.album).toHaveLength(1); expect(state.ownership[0].activeOwnedCount).toBe(1);
  type H = ApiFromModules<{ brokerage: typeof brokerageModule }>['brokerage']['history'];
  const history = makeFunctionReference<'query', FunctionArgs<H>, FunctionReturnType<H>>('brokerage:history');
  const historyPage = await f.owner.query(history, { paginationOpts: { cursor: null, numItems: 10 } });
  expect(historyPage.page[0]).toMatchObject({ session: { status: 'purchased' }, purchase: { vehicleGameId: result.receipt.vehicleGameId, price: 710000 } });
});
test('two devices create one car and payment', async () => {
  const f = await fixture();
  const results = await Promise.all([f.owner.mutation(purchase, args(f)), f.owner.mutation(purchase, { ...args(f), requestId: 'device_two' })]);
  expect(results[0].receipt.vehicleGameId).toBe(results[1].receipt.vehicleGameId);
  expect((await f.t.run(ctx => ctx.db.query('brokeragePurchases').collect()))).toHaveLength(1);
});
test('daily buy right is consumed once on completed purchase, and reset uses Istanbul day', async () => {
  const f = await fixture();
  const day = brokerageDay(Date.now());
  await f.t.run(ctx => ctx.db.insert('brokerageDailyUsage', { playerId: f.playerId,
    day, buyCompleted: 2, sellCompleted: 3, updatedAt: Date.now() }));
  expect((await f.owner.query(readiness, { sessionId: f.sessionId })).canPurchase).toBe(true);
  await f.owner.mutation(purchase, args(f));
  await f.owner.mutation(purchase, args(f));
  const usage = await f.t.run(ctx => ctx.db.query('brokerageDailyUsage')
    .withIndex('by_playerId_and_day', q => q.eq('playerId', f.playerId).eq('day', day)).unique());
  expect(usage).toMatchObject({ buyCompleted: 3, sellCompleted: 3 });
});
test('daily buy limit rejects purchase without debit, vehicle delivery or right consumption', async () => {
  const f = await fixture();
  const day = brokerageDay(Date.now());
  await f.t.run(ctx => ctx.db.insert('brokerageDailyUsage', { playerId: f.playerId,
    day, buyCompleted: 3, sellCompleted: 0, updatedAt: Date.now() }));
  expect(await f.owner.query(readiness, { sessionId: f.sessionId })).toMatchObject({ canPurchase: false, reason: 'daily_limit' });
  await expect(f.owner.mutation(purchase, args(f))).rejects.toThrow('BROKERAGE_DAILY_BUY_LIMIT');
  expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
  expect(await f.t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(0);
});
test.each([0, -1, 710000.1, Number.MAX_SAFE_INTEGER + 1])('rejects invalid amount %s', async quotedPrice => {
  const f = await fixture();
  await expect(f.owner.mutation(purchase, { ...args(f), quotedPrice })).rejects.toThrow('BROKERAGE_INVALID_AMOUNT');
});
test('held balance is not subtracted twice; fees are separately itemized and retry survives expiry', async () => {
  const f = await fixture();
  await f.t.run(async ctx => {
    await ctx.db.patch(f.playerId, { balance: 710000, blockedBalance: 200000 });
    await ctx.db.insert('brokerageInspections', { sessionId: f.sessionId, playerId: f.playerId, kind: 'records',
      status: 'completed', attempt: 1, fee: 2000, chargedFee: 2000, createdAt: NOW, readyAt: NOW, completedAt: NOW });
  });
  const result = await f.owner.mutation(purchase, args(f));
  expect(result.receipt).toMatchObject({ price: 710000, inspectionFees: 2000, repairCosts: 0, netProfit: null });
  vi.setSystemTime(NOW + 9999999);
  expect((await f.owner.mutation(purchase, args(f))).replayed).toBe(true);
  await expect(f.owner.mutation(purchase, { ...args(f), expectedRevision: 4 })).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
});
test('parts-only truth cannot be repaired or treated as a drivable clean car', async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.patch(f.secretId, { currentDamageClass: 'total_loss', damagedParts: ['hood'], repairCost: 100000,
    drivability: 'scrap', airbagCondition: 'faulty', structuralCondition: 'damaged' }));
  const result = await f.owner.mutation(purchase, args(f));
  const vehicle = (await f.t.run(ctx => ctx.db.query('vehicles').first()))!;
  expect(vehicle.availability).toMatchObject({ partsOnly: true, hasUnrepairedDamage: true, hasScrapHistory: false });
  expect((await f.t.run(ctx => ctx.db.query('vehicleConditions').first()))!).toMatchObject({ airbagStatus: 'deployed', damageRecordKnown: false });
  await expect(f.owner.mutation(api.vehicles.repairVehicle, { vehicleGameId: result.receipt.vehicleGameId })).rejects.toThrow('parça');
});
test.each(['owner', 'expired', 'revision', 'funds', 'pending', 'price', 'model', 'pointer', 'full'] as const)('rejects %s without partial delivery', async kind => {
  const f = await fixture();
  await f.t.run(async ctx => {
    if (kind === 'expired') await ctx.db.patch(f.sessionId, { conversationExpiresAt: NOW });
    if (kind === 'funds') await ctx.db.patch(f.playerId, { balance: 709999 });
    if (kind === 'pending') await ctx.db.patch(f.sessionId, { inspectionStatus: 'pending' });
    if (kind === 'model') await ctx.db.patch(f.sessionId, { model3d: undefined });
    if (kind === 'pointer') { const p = (await ctx.db.query('brokeragePlayers').first())!; await ctx.db.patch(p._id, { activeSessionId: undefined }); }
    if (kind === 'full') await ctx.db.insert('vehicleOwnershipSummaries', { playerId: f.playerId, activeOwnedCount: 12, activeListedCount: 0, updatedAt: NOW });
  });
  await expect((kind === 'owner' ? f.other : f.owner).mutation(purchase, { ...args(f),
    ...(kind === 'revision' ? { expectedRevision: 2 } : {}), ...(kind === 'price' ? { quotedPrice: 1 } : {}) })).rejects.toThrow();
  expect(await f.t.run(ctx => ctx.db.query('brokeragePurchases').collect())).toHaveLength(0);
  expect(await f.t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(0);
});
test('downstream failure rolls back debit and delivery; retry succeeds', async () => {
  const f = await fixture();
  const spy = vi.spyOn(trade, 'notifyLevelUp').mockRejectedValueOnce(new Error('injected'));
  await expect(f.owner.mutation(purchase, args(f))).rejects.toThrow('injected'); spy.mockRestore();
  expect((await f.t.run(ctx => ctx.db.get(f.playerId)))!.balance).toBe(1000000);
  expect(await f.t.run(ctx => ctx.db.query('vehicles').collect())).toHaveLength(0);
  expect((await f.owner.mutation(purchase, args(f))).replayed).toBe(false);
});
test('repair and resale retain permanent writeoff history and itemized costs', async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.patch(f.secretId, { currentDamageClass: 'light', damagedParts: ['hood'], repairCost: 10000 }));
  const bought = await f.owner.mutation(purchase, args(f)), vehicleGameId = bought.receipt.vehicleGameId;
  await f.owner.mutation(api.vehicles.repairVehicle, { vehicleGameId });
  const condition = (await f.t.run(ctx => ctx.db.query('vehicleConditions').first()))!;
  expect(condition).toMatchObject({ damageClass: 'none', permanentHistory: { hasTotalLossHistory: true, worstDamageClass: 'total_loss' } });
  await f.t.run(async ctx => {
    const buyer = (await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', f.otherUserId)).unique())!;
    const seller = (await ctx.db.get(f.playerId))!, vehicle = (await ctx.db.query('vehicles').first())!;
    await trade.settleDirectSale(ctx, { buyer, seller, vehicle, price: 800000, source: 'direct' });
  });
  expect((await f.owner.query(readiness, { sessionId: f.sessionId })).receipt).toMatchObject({
    repairCosts: 10000, saleFees: 16000, proceeds: 784000, netProfit: 64000,
  });
  expect((await f.t.run(ctx => ctx.db.query('vehicleConditions').first()))!.permanentHistory).toEqual(condition.permanentHistory);
});
test('paid resale report and shared report preserve unknown amount and permanent history', async () => {
  const f = await fixture(), result = await f.owner.mutation(purchase, args(f));
  const vehicleGameId = result.receipt.vehicleGameId;
  await f.t.run(ctx => ctx.db.insert('listings', {
    gameId: 'resale-report', vehicleGameId, brand: 'Pejo', model: '301', trim: 'Standart', year: 2017, mileage: 248000,
    price: 800000, location: 'İstanbul', sellerType: 'player', sellerId: f.playerId, sellerName: 'Simsar', sellerRating: 5,
    status: 'active', fuel: 'Dizel', transmission: 'Manuel', color: 'Beyaz', postedAtLabel: 'Şimdi', publishedAt: NOW,
    inspectionShared: true,
  }));
  const pending = await f.owner.mutation(api.inspections.beginInspection, { listingGameId: 'resale-report' });
  vi.setSystemTime(pending.readyAt);
  await f.owner.mutation(api.inspections.runInspection, { listingGameId: 'resale-report', requestId: pending.requestId! });
  const report = await f.owner.query(api.inspections.myInspectionForListing, { listingGameId: 'resale-report' });
  expect(report?.condition).toMatchObject({ damageRecordKnown: false, permanentHistory: { worstDamageClass: 'total_loss', hasTotalLossHistory: true } });
  const shared = await f.other.query(api.inspections.sharedForListing, { listingGameId: 'resale-report', now: Date.now() });
  expect(shared?.condition).toMatchObject({ damageRecordKnown: false, permanentHistory: { hasTotalLossHistory: true } });
  expect((await f.owner.query(api.vehicles.myDeclarationDefaults, { gameId: vehicleGameId })).damageRecordKnown).toBe(false);
});

