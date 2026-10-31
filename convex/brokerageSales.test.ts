import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';
import { DEFAULT_BROKERAGE_SETTINGS } from './lib/brokerage';
import { DEFAULT_BROKERAGE_CONTENT } from './lib/brokerageContent';
import { DEFAULT_SALE_BUYER_RESPONSE_LINES, DEFAULT_SALE_TOPIC_QUESTIONS, saleTopicQuestion } from './lib/brokerageSaleDialogue';

const NOW = Date.parse('2026-10-28T16:00:00Z');
const start = makeFunctionReference<'mutation', { requestId: string; vehicleGameId?: string; askingPrice?: number }, any>('brokerageSales:start');
const cancel = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSaleSessions'>; expectedRevision: number; requestId: string }, any>('brokerageSales:cancel');
const resume = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSaleSessions'> }, any>('brokerageSales:resume');
const complete = makeFunctionReference<'mutation', { sessionId: Id<'brokerageSaleSessions'>; expectedRevision: number;
  quotedPrice: number; requestId: string; confirmed: true }, any>('brokerageSales:complete');
const availability = makeFunctionReference<'query', Record<string, never>, any>('brokerageSales:availability');
const saveDeclaration = makeFunctionReference<'mutation', any, any>('brokerageSales:saveDeclaration');
const currentDeclaration = makeFunctionReference<'query', { sessionId: Id<'brokerageSaleSessions'> }, any>('brokerageSales:currentDeclaration');
const saleReply = makeFunctionReference<'mutation', any, any>('brokerageSales:reply');
const currentDialogue = makeFunctionReference<'query', { sessionId: Id<'brokerageSaleSessions'> }, any>('brokerageSales:currentDialogue');
const currentInspection = makeFunctionReference<'query', { sessionId: Id<'brokerageSaleSessions'> }, any>('brokerageSales:currentInspection');
const decideInspection = makeFunctionReference<'mutation', any, any>('brokerageSales:decideInspection');
const saleReportQuote = makeFunctionReference<'query', any, any>('brokerageSaleReports:quote');
const prepareSaleReport = makeFunctionReference<'mutation', any, any>('brokerageSaleReports:prepare');
const openPrice = makeFunctionReference<'mutation', any, any>('brokerageSales:openPrice');
const counterPrice = makeFunctionReference<'mutation', any, any>('brokerageSales:counterPrice');
const acceptPrice = makeFunctionReference<'mutation', any, any>('brokerageSales:acceptPrice');
const currentPrice = makeFunctionReference<'query', any, any>('brokerageSales:currentPrice');
const publishDueStock = makeFunctionReference<'mutation', { stockId?: Id<'brokerageSystemStock'> }, number>('brokerageSaleStock:publishDue');
const stockAdminList = makeFunctionReference<'query', { status: 'pending' | 'blocked' | 'listed' | 'scrapped' }, any>('brokerageSaleStockAdmin:list');
const stockAdminManage = makeFunctionReference<'mutation', { id: Id<'brokerageSystemStock'>; action: 'publish' | 'defer' | 'block' | 'unblock'; deferHours?: number }, any>('brokerageSaleStockAdmin:manage');
const recentStats = makeFunctionReference<'query', Record<string, never>, any>('brokerageSaleAdminStats:recent');

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllTimers(); vi.useRealTimers(); });

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    const playerId = await ctx.db.insert('players', {
      userId, role: 'player', displayName: 'Satıcı', username: 'seller', avatarInitials: 'SA',
      city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni',
      reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0,
      followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: [],
      showcaseVehicleIds: [], createdAt: NOW,
    });
    const sceneStorageId = await ctx.storage.store(new Blob(['fixture image'], { type: 'image/png' }));
    await (ctx.db as unknown as { patch(id: Id<'_storage'>, fields: { contentType: string }): Promise<void> })
      .patch(sceneStorageId, { contentType: 'image/png' });
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', {
      version: 1, status: 'published', publishedAt: NOW, createdAt: NOW, createdBy: playerId,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS, saleEnabled: true, searchMinMs: 60_000, searchMaxMs: 60_000 },
    });
    const contentVersionId = await ctx.db.insert('brokerageContentVersions', {
      key: 'murat', version: 1, status: 'published', publishedAt: NOW, createdAt: NOW, createdBy: playerId,
      npcName: 'Murat', locationName: 'Sanayi', content: { ...DEFAULT_BROKERAGE_CONTENT, sceneStorageId },
    });
    const catalogId = await ctx.db.insert('vehicleCatalog', {
      brand: 'Pejo', model: '301', model3d: 'pejo-301', category: 'Otomobil', bodyType: 'Sedan',
      defaultFuel: 'Dizel', defaultTransmission: 'Manuel', baseMarketValue: 800_000,
      yearsData: [{ year: 2017, marketValue: 800_000 }], createdAt: NOW,
    });
    const candidateId = await ctx.db.insert('brokerageCandidates', {
      contentVersionId, catalogId, model3d: 'pejo-301', vehicleType: 'car', condition: 'normal',
      claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148_000,
        fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760_000 },
      truth: { floorPrice: 610_000, referenceValue: 680_000, honesty: 30, patience: 70,
        trueMileage: 248_000, currentDamageClass: 'none', worstHistoricalDamageClass: 'total_loss',
        hasTotalLossHistory: true, structuralCondition: 'repaired', airbagCondition: 'replaced',
        enginePercent: 80, transmissionPercent: 90, bodyPercent: 95, paintedParts: [],
        replacedParts: ['hood'], damagedParts: [], repairCost: 0 }, weight: 1, createdAt: NOW, createdBy: playerId,
    });
    await ctx.db.insert('brokerageSearchControl', { key: 'current', revision: 0, enabled: true,
      pauseNewSearches: false, settingsVersionId, candidateIds: [candidateId], updatedAt: NOW, updatedBy: playerId });
    await ctx.db.insert('vehicles', { gameId: 'owned-car', brand: 'Pejo', model: '301', trim: 'Base',
      year: 2017, mileage: 140_000, color: 'white', colorName: 'Beyaz', fuel: 'Dizel', transmission: 'Manuel',
      marketValue: 800_000, lastSalePrice: 600_000, rarity: 'standard', ownerType: 'player',
      ownerId: playerId, ownerName: 'Satıcı', ownershipHistory: [{ id: 'own-1', ownerType: 'player',
        ownerId: playerId, ownerName: 'Satıcı', acquiredAt: NOW, acquiredPrice: 600_000 }], createdAt: NOW });
    await ctx.db.insert('vehicleConditions', { vehicleGameId: 'owned-car', enginePercent: 70,
      transmissionPercent: 75, bodyPercent: 65, paintedParts: ['hood'], replacedParts: ['door'],
      damagedParts: ['roof'], damageClass: 'heavy', damageRecord: 120_000, airbagStatus: 'replaced',
      mileageVerified: true, overallPercent: 68, drivability: 'requires_repair' });
    return { userId, playerId };
  });
  return { t, ids, player: t.withIdentity({ subject: ids.userId }) };
}

describe('NPC vehicle sale foundation', () => {
  it('chooses a garage vehicle on the server and replays the same choice', async () => {
    const f = await fixture();
    const args = { requestId: 'random_sale_start' };
    const first = await f.player.mutation(start, args);
    expect(first.session.vehicleGameId).toBe('owned-car');
    expect(first.session.askingPrice).toBe(800_000);
    const replay = await f.player.mutation(start, args);
    expect(replay.replayed).toBe(true);
    expect(replay.session.id).toBe(first.session.id);
  });

  it('does not start a random sale when the garage has no eligible vehicle', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique();
      if (!vehicle) throw new Error('Fixture vehicle missing');
      await ctx.db.patch(vehicle._id, { collectibleOnly: true });
    });
    await expect(f.player.mutation(start, { requestId: 'random_sale_empty' }))
      .rejects.toThrow('BROKERAGE_NO_ELIGIBLE_VEHICLE');
  });

  it('finds an eligible garage vehicle beyond the first 500 records', async () => {
    const f = await fixture();
    const base = await f.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique();
      if (!vehicle) throw new Error('Fixture vehicle missing');
      await ctx.db.patch(vehicle._id, { collectibleOnly: true });
      const { _id, _creationTime, ...fields } = vehicle;
      return fields;
    });
    for (let batch = 0; batch < 5; batch++) {
      await f.t.run(async ctx => {
        for (let i = 0; i < 100; i++) await ctx.db.insert('vehicles', {
          ...base, gameId: `collectible-${batch}-${i}`, collectibleOnly: true,
        });
      });
    }
    await f.t.run(ctx => ctx.db.insert('vehicles', { ...base, gameId: 'eligible-after-500' }));
    const started = await f.player.mutation(start, { requestId: 'random_sale_after_500' });
    expect(started.session.vehicleGameId).toBe('eligible-after-500');
  });

  it('shows the remaining daily sale right without consuming it on travel', async () => {
    const f = await fixture();
    expect(await f.player.query(availability, {})).toMatchObject({ enabled: true,
      dailyLimit: 3, completedToday: 0, remainingToday: 3,
      dailyBuyLimit: 3, buyCompletedToday: 0, buyRemainingToday: 3, day: '2026-10-28' });
    const started = await f.player.mutation(start, { requestId: 'sale_start_quota', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    expect(started.session.status).toBe('traveling');
    expect(await f.player.query(availability, {})).toMatchObject({ completedToday: 0, remainingToday: 3 });
  });
  it('uses the published sale travel range for a new session', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings,
        saleTravelMinMs: 12_000, saleTravelMaxMs: 12_000 } });
    });
    const started = await f.player.mutation(start, { requestId: 'custom_travel_01', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    expect(started.session.travelReadyAt - started.serverNow).toBe(12_000);
  });
  it('keeps the sale opening and inspection behavior pinned to the starting settings version', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const original = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(original!._id, { settings: { ...original!.settings,
        saleBuyerOpeningLines: { emre: 'Emre açılış.', kemal: 'Kemal açılış.',
          murat: 'Önce aracın durumunu konuşalım.', selim: 'Selim açılış.',
          hasan: 'Hasan açılış.', orhan: 'Orhan açılış.' },
        saleBuyerResponseLines: { ...DEFAULT_SALE_BUYER_RESPONSE_LINES,
          murat: { ...DEFAULT_SALE_BUYER_RESPONSE_LINES.murat,
            clear: 'Murat bu açıklamayı kabul etti.' } },
        saleTopicQuestions: { ...DEFAULT_SALE_TOPIC_QUESTIONS,
          opening: ['Bu aracı neden satıyorsun?', 'Satma kararını neden verdin?'],
          body: ['Kaportayı açıkça anlatır mısın?', 'Boyalı parçaları söyler misin?'] },
        saleInspectionMethods: { emre: 'visual', kemal: 'records', murat: 'visual',
          selim: 'comprehensive', hasan: 'visual', orhan: 'records' },
        saleInspectionPremiumPercent: 200, saleInspectionLowTrustThreshold: 0,
        saleInspectionAppealTrust: { emre: 65, kemal: 58, murat: 0,
          selim: 72, hasan: 54, orhan: 62 } } });
    });
    const started = await f.player.mutation(start, { requestId: 'sale_pinned_settings_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const newer = await ctx.db.insert('brokerageSettingsVersions', {
        version: 2, status: 'published', publishedAt: NOW, createdAt: NOW,
        createdBy: f.ids.playerId, settings: { ...DEFAULT_BROKERAGE_SETTINGS, saleEnabled: true } });
      await ctx.db.patch(control!._id, { settingsVersionId: newer });
    });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const dialogue = await f.player.query(currentDialogue, { sessionId: ready.session.id });
    expect(dialogue.opening).toBe('Önce aracın durumunu konuşalım.');
    expect(['Bu aracı neden satıyorsun?', 'Satma kararını neden verdin?']).toContain(dialogue.question);
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const declared = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_pinned_settings_claim', claim });
    const firstReply = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision, requestId: 'sale_pinned_settings_turn_1',
      topic: 'opening', choice: 'honest' });
    expect(firstReply.buyerText).toBe('Murat bu açıklamayı kabul etti.');
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 1, requestId: 'sale_pinned_settings_turn_2',
      topic: 'body', choice: 'honest' });
    const requested = await f.player.query(currentInspection, { sessionId: ready.session.id });
    expect(requested.kind).toBe('visual');
    const persuaded = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_pinned_settings_appeal',
      choice: 'persuade' });
    expect(persuaded.status).toBe('waived');
  });
  it('does not select a buyer whose sale weight is zero', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings,
        saleBuyerWeights: { emre: 1, kemal: 1, murat: 0, selim: 1, hasan: 1, orhan: 1 } } });
    });
    await expect(f.player.mutation(start, { requestId: 'weight_zero_01',
      vehicleGameId: 'owned-car', askingPrice: 850_000 })).rejects.toThrow('BROKERAGE_NO_BUYER');
  });
  it('snapshots a damaged owned vehicle, starts travel once, and locks other transfers', async () => {
    const f = await fixture();
    const args = { requestId: 'sale_start_01', vehicleGameId: 'owned-car', askingPrice: 850_000 };
    const first = await f.player.mutation(start, args);
    expect(first.session).toMatchObject({ status: 'traveling', vehicle: { damageClass: 'heavy', damagedParts: ['roof'] } });
    expect((await f.player.mutation(start, args)).session.id).toBe(first.session.id);
    await expect(f.player.mutation(start, { ...args, requestId: 'sale_start_02' })).rejects.toThrow('BROKERAGE_ACTIVE_SESSION');
    const state = await f.t.run(async ctx => ({
      player: await ctx.db.get(f.ids.playerId),
      lock: await ctx.db.query('brokerageSaleLocks').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', 'owned-car')).unique(),
      usage: await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', f.ids.playerId).eq('day', '2026-10-28')).unique(),
    }));
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.lock?.active).toBe(true);
    expect(state.usage).toBeNull();
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: first.session.id });
    expect(ready.session.status).toBe('ready');
    const stopped = await f.player.mutation(cancel, { sessionId: first.session.id, expectedRevision: ready.session.revision, requestId: 'sale_cancel_01' });
    expect(stopped.session.status).toBe('cancelled');
    expect((await f.player.mutation(cancel, { sessionId: first.session.id, expectedRevision: ready.session.revision, requestId: 'sale_cancel_01' })).replayed).toBe(true);
    expect((await f.t.run(ctx => ctx.db.query('brokerageSaleLocks').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', 'owned-car')).unique()))?.active).toBe(false);
  });

  it('rejects a seller without an available daily completed-sale right', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.insert('brokerageDailyUsage', { playerId: f.ids.playerId,
      day: '2026-10-28', buyCompleted: 0, sellCompleted: 3, updatedAt: NOW }));
    await expect(f.player.mutation(start, { requestId: 'sale_limit_01', vehicleGameId: 'owned-car', askingPrice: 850_000 }))
      .rejects.toThrow('BROKERAGE_DAILY_SELL_LIMIT');
  });

  it('rejects another owner and a vehicle already in an active listing', async () => {
    const f = await fixture();
    const args = { requestId: 'sale_conflict_01', vehicleGameId: 'owned-car', askingPrice: 850_000 };
    const secondUser = await f.t.run(ctx => ctx.db.insert('users', {}));
    await f.t.run(ctx => ctx.db.insert('players', {
      userId: secondUser, role: 'player', displayName: 'Başka oyuncu', username: 'other', avatarInitials: 'BO',
      city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5,
      reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
      totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW,
    }));
    await expect(f.t.withIdentity({ subject: secondUser }).mutation(start, args)).rejects.toThrow('BROKERAGE_VEHICLE_UNAVAILABLE');
    await f.t.run(ctx => ctx.db.insert('listings', {
      gameId: 'sale-conflict-listing', vehicleGameId: 'owned-car', brand: 'Pejo', model: '301',
      trim: 'Base', year: 2017, mileage: 140_000, price: 850_000, location: 'İstanbul',
      sellerType: 'player', sellerId: f.ids.playerId, sellerName: 'Satıcı', sellerRating: 5,
      status: 'active', fuel: 'Dizel', transmission: 'Manuel', color: 'white', postedAtLabel: 'Şimdi',
      publishedAt: NOW,
    }));
    await expect(f.player.mutation(start, args)).rejects.toThrow('aktif bir satış ilanında');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSaleSessions').collect())).toHaveLength(0);
  });

  it('settles an agreed sale exactly once, pays net proceeds, and consumes one daily right', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_complete', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    await f.t.run(ctx => ctx.db.patch(ready.session.id, { status: 'agreed', acceptedPrice: 750_000,
      revision: ready.session.revision + 1 }));
    const args = { sessionId: ready.session.id, expectedRevision: ready.session.revision + 1,
      quotedPrice: 750_000, requestId: 'sale_complete_01', confirmed: true as const };
    const result = await f.player.mutation(complete, args);
    expect(result.replayed).toBe(false);
    expect(result.receipt.price).toBe(750_000);
    expect(result.receipt.proceeds).toBe(750_000 - result.receipt.fee);
    expect((await f.player.mutation(complete, args)).replayed).toBe(true);
    const state = await f.t.run(async ctx => ({
      player: await ctx.db.get(f.ids.playerId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique(),
      usage: await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', f.ids.playerId).eq('day', '2026-10-28')).unique(),
      receipts: await ctx.db.query('brokerageSaleReceipts').collect(),
      stock: await ctx.db.query('brokerageSystemStock').collect(),
      transactions: await ctx.db.query('transactions').collect(),
    }));
    expect(state.player?.balance).toBeGreaterThanOrEqual(1_000_000 + result.receipt.proceeds);
    expect(state.player?.saleCount).toBe(1);
    expect(state.vehicle?.ownerType).toBe('system');
    expect(state.vehicle?.ownerId).toBe('system-brokerage-stock');
    expect(state.usage?.sellCompleted).toBe(1);
    expect(await f.player.query(availability, {})).toMatchObject({
      completedToday: 1, remainingToday: 2,
      cooldownUntil: NOW + 60_000 + DEFAULT_BROKERAGE_SETTINGS.cooldownMs,
    });
    expect(state.receipts).toHaveLength(1);
    expect(state.transactions).toHaveLength(1);
    expect(state.stock).toHaveLength(1);
    expect(state.stock[0].status).toBe('blocked');
  });

  it('does not pay or consume a right when the car changes before completion', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_changed', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    await f.t.run(async ctx => {
      await ctx.db.patch(ready.session.id, { status: 'agreed', acceptedPrice: 750_000,
        revision: ready.session.revision + 1 });
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique();
      if (vehicle) await ctx.db.patch(vehicle._id, { mileage: vehicle.mileage + 1 });
    });
    await expect(f.player.mutation(complete, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision + 1, quotedPrice: 750_000,
      requestId: 'sale_complete_changed', confirmed: true })).rejects.toThrow('BROKERAGE_VEHICLE_CHANGED');
    const state = await f.t.run(async ctx => ({ player: await ctx.db.get(f.ids.playerId),
      usage: await ctx.db.query('brokerageDailyUsage').collect(),
      transactions: await ctx.db.query('transactions').collect() }));
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.usage).toHaveLength(0);
    expect(state.transactions).toHaveLength(0);
  });

  it('rejects a replay key with another price and keeps the original receipt', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_replay', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    await f.t.run(ctx => ctx.db.patch(ready.session.id, { status: 'agreed', acceptedPrice: 750_000,
      revision: ready.session.revision + 1 }));
    const args = { sessionId: ready.session.id, expectedRevision: ready.session.revision + 1,
      quotedPrice: 750_000, requestId: 'sale_complete_replay', confirmed: true as const };
    await f.player.mutation(complete, args);
    await expect(f.player.mutation(complete, { ...args, quotedPrice: 740_000 }))
      .rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSaleReceipts').collect())).toHaveLength(1);
  });

  it('does not settle an expired agreement', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_expire', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    await f.t.run(ctx => ctx.db.patch(started.session.id, { status: 'agreed', acceptedPrice: 750_000, revision: 1 }));
    vi.setSystemTime(started.session.conversationExpiresAt);
    await expect(f.player.mutation(complete, { sessionId: started.session.id, expectedRevision: 1,
      quotedPrice: 750_000, requestId: 'sale_complete_expire', confirmed: true }))
      .rejects.toThrow('BROKERAGE_SALE_NOT_AGREED');
    const state = await f.t.run(async ctx => ({ player: await ctx.db.get(f.ids.playerId),
      usage: await ctx.db.query('brokerageDailyUsage').collect(), receipts: await ctx.db.query('brokerageSaleReceipts').collect() }));
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.usage).toHaveLength(0);
    expect(state.receipts).toHaveLength(0);
  });

  it('uses the Istanbul completion day when travel crosses midnight', async () => {
    const f = await fixture();
    const beforeMidnight = Date.parse('2026-10-28T20:59:30Z');
    vi.setSystemTime(beforeMidnight);
    const started = await f.player.mutation(start, { requestId: 'sale_start_midnight', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    expect(await f.t.run(ctx => ctx.db.query('brokerageDailyUsage').collect())).toHaveLength(0);
    vi.setSystemTime(beforeMidnight + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    await f.t.run(ctx => ctx.db.patch(ready.session.id, { status: 'agreed', acceptedPrice: 750_000,
      revision: ready.session.revision + 1 }));
    const result = await f.player.mutation(complete, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision + 1, quotedPrice: 750_000,
      requestId: 'sale_complete_midnight', confirmed: true });
    expect(result.receipt.day).toBe('2026-10-29');
    const usage = await f.t.run(ctx => ctx.db.query('brokerageDailyUsage').collect());
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ day: '2026-10-29', sellCompleted: 1, buyCompleted: 0 });
  });

  it('persists truthful, incomplete, and misleading claims without changing actual condition', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_claims', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const honest = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const first = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_claim_01', claim: honest });
    expect(first.claimRevision).toBe(1);
    expect((await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_claim_01', claim: honest })).claimRevision).toBe(1);
    await expect(f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_claim_01', claim: { ...honest, mileage: 90_000 } }))
      .rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    const partial = { ...honest, replacedParts: null, damagedParts: null };
    const second = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: first.sessionRevision, requestId: 'sale_claim_02', claim: partial });
    const misleading = { ...honest, damageClass: 'none', replacedParts: [] };
    const third = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: second.sessionRevision, requestId: 'sale_claim_03', claim: misleading });
    expect((await f.player.query(currentDeclaration, { sessionId: ready.session.id })).claim).toEqual(misleading);
    const state = await f.t.run(async ctx => ({
      claims: await ctx.db.query('brokerageSaleDeclarations')
        .withIndex('by_sessionId_and_claimRevision', q => q.eq('sessionId', ready.session.id)).collect(),
      condition: await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'owned-car')).unique(),
    }));
    expect(state.claims.map(row => row.assessmentOverall)).toEqual(['incomplete', 'incomplete', 'misleading']);
    expect(state.claims[2].misleadingFields).toContain('damageClass');
    expect(state.claims[2].misleadingFields).toContain('replacedParts');
    expect(state.condition).toMatchObject({ damageClass: 'heavy', replacedParts: ['door'], damagedParts: ['roof'] });
    expect(third.claimRevision).toBe(3);
    const stopped = await f.player.mutation(cancel, { sessionId: ready.session.id,
      expectedRevision: third.sessionRevision, requestId: 'sale_cancel_claims' });
    expect(stopped.session.status).toBe('cancelled');
    await expect(f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: stopped.session.revision, requestId: 'sale_claim_after_cancel', claim: honest }))
      .rejects.toThrow('BROKERAGE_SALE_DECLARATION_UNAVAILABLE');
  });

  it('does not accept a new claim after the conversation expires', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_claim_expiry',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(started.session.conversationExpiresAt);
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    await expect(f.player.mutation(saveDeclaration, { sessionId: started.session.id,
      expectedRevision: started.session.revision, requestId: 'sale_claim_expired', claim }))
      .rejects.toThrow('BROKERAGE_SALE_DECLARATION_UNAVAILABLE');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSaleDeclarations').collect())).toHaveLength(0);
  });

  it('preserves buyer turns, handles repeats, and does not reveal hidden condition', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_dialogue',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const falseClaim = { mileage: 140_000, damageClass: 'none', paintedParts: [],
      replacedParts: [], damagedParts: [], structuralCondition: 'intact',
      airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_claim_for_dialogue', claim: falseClaim });
    const first = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_dialogue_01',
      topic: 'body', choice: 'honest' });
    expect(first.playerText).toContain('değişen yok');
    expect(first.buyerText).not.toMatch(/uyuşmuyor|değişmiş|yalan/);
    const afterFirst = await f.player.query(currentDialogue, { sessionId: ready.session.id });
    expect(afterFirst.topic).toBe('mileage');
    expect(afterFirst.question).not.toBe(saleTopicQuestion('opening', ready.session.id));
    expect((await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_dialogue_01',
      topic: 'body', choice: 'honest' })).turn).toBe(1);
    await expect(f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_dialogue_01',
      topic: 'damage', choice: 'honest' })).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    const second = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision + 1, requestId: 'sale_dialogue_02',
      topic: 'body', choice: 'honest' });
    expect(second.expression).toBe('skeptical');
    expect(second.patience).toBeLessThan(first.patience);
    const reloaded = await f.player.query(currentDialogue, { sessionId: ready.session.id });
    expect(reloaded.turns.map((turn: { turn: number }) => turn.turn)).toEqual([1, 2]);
    expect(reloaded.topic).toBe('body');
    expect((await f.t.run(ctx => ctx.db.query('brokerageSaleTurns').collect()))).toHaveLength(2);
    await expect(f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision + 2, requestId: 'sale_dialogue_fake_evidence',
      topic: 'evidence', choice: 'show_record' })).rejects.toThrow('BROKERAGE_EVIDENCE_NOT_AVAILABLE');
  });

  it('requires a decision for buyer-requested inspection and never charges the seller', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_inspection_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'none', paintedParts: [],
      replacedParts: [], damagedParts: [], structuralCondition: 'intact',
      airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_inspection_claim', claim });
    const first = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_inspection_turn_1',
      topic: 'body', choice: 'honest' });
    expect(first.buyerText).not.toContain('uyuşmuyor');
    expect(await f.player.query(currentInspection, { sessionId: ready.session.id })).toBeNull();
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision + 1, requestId: 'sale_inspection_turn_2',
      topic: 'mileage', choice: 'honest' });
    const requested = await f.player.query(currentInspection, { sessionId: ready.session.id });
    expect(requested).toMatchObject({ kind: 'comprehensive', status: 'requested', fee: 0 });
    await expect(f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_inspection_blocked_turn',
      topic: 'damage', choice: 'honest' })).rejects.toThrow('BROKERAGE_INSPECTION_DECISION_REQUIRED');
    const completed = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_inspection_accept', choice: 'accept' });
    expect(completed).toMatchObject({ status: 'completed', fee: 0 });
    expect(completed.contradictions).toContain('damageClass');
    expect(completed.contradictions).toContain('paintedParts');
    const afterInspection = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: completed.sessionRevision, requestId: 'sale_inspection_truth_confrontation',
      topic: 'damage', choice: 'honest' });
    expect(afterInspection.buyerText).toContain('uyuşmuyor');
    expect((await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_inspection_accept', choice: 'accept' })).status).toBe('completed');
    await expect(f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_inspection_accept', choice: 'decline' }))
      .rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    const state = await f.t.run(async ctx => ({ player: await ctx.db.get(f.ids.playerId),
      usage: await ctx.db.query('brokerageDailyUsage').collect() }));
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.usage).toHaveLength(0);
  });

  it('does not reveal damage through an unaccepted inspection and releases the car on refusal', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_refuse_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'none', paintedParts: [], replacedParts: [],
      damagedParts: [], structuralCondition: 'intact', airbagStatus: 'original',
      enginePercent: 100, transmissionPercent: 100 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_refuse_claim', claim });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_refuse_turn_1',
      topic: 'body', choice: 'honest' });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision + 1, requestId: 'sale_refuse_turn_2',
      topic: 'mileage', choice: 'honest' });
    const pending = await f.player.query(currentInspection, { sessionId: ready.session.id });
    expect(pending.contradictions).toEqual([]);
    const refused = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: pending.sessionRevision, requestId: 'sale_refuse_decision', choice: 'decline' });
    expect(refused).toMatchObject({ status: 'declined', fee: 0, contradictions: [] });
    const state = await f.t.run(async ctx => ({ session: await ctx.db.get(ready.session.id as Id<'brokerageSaleSessions'>),
      player: await ctx.db.get(f.ids.playerId),
      lock: await ctx.db.query('brokerageSaleLocks')
        .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', 'owned-car')).unique() }));
    expect(state.session?.status).toBe('buyer_left');
    expect(state.lock?.active).toBe(false);
    expect(state.player?.balance).toBe(1_000_000);
  });

  it('allows one persuasion attempt and keeps the inspection decision open if it fails', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_persuade_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_persuade_claim', claim });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_persuade_turn_1',
      topic: 'body', choice: 'honest' });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision + 1, requestId: 'sale_persuade_turn_2',
      topic: 'mileage', choice: 'honest' });
    const requested = await f.player.query(currentInspection, { sessionId: ready.session.id });
    const persuaded = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: requested.sessionRevision, requestId: 'sale_persuade_once', choice: 'persuade' });
    expect(persuaded).toMatchObject({ status: 'requested', appealTried: true, fee: 0 });
    await expect(f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: persuaded.sessionRevision, requestId: 'sale_persuade_twice', choice: 'persuade' }))
      .rejects.toThrow('BROKERAGE_INSPECTION_APPEAL_USED');
    const accepted = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: persuaded.sessionRevision, requestId: 'sale_persuade_accept', choice: 'accept' });
    expect(accepted.status).toBe('completed');
  });

  it('charges one optional seller report only after confirmation and reveals it only when shared', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_report_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'none', paintedParts: [], replacedParts: [],
      damagedParts: [], structuralCondition: 'intact', airbagStatus: 'original',
      enginePercent: 100, transmissionPercent: 100 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_report_claim', claim });
    const quote = await f.player.query(saleReportQuote, { sessionId: ready.session.id });
    expect(quote).toMatchObject({ fee: 10_000, available: true, report: null });
    expect((await f.t.run(ctx => ctx.db.get(f.ids.playerId)))?.balance).toBe(1_000_000);
    const args = { sessionId: ready.session.id, expectedRevision: declaration.sessionRevision,
      requestId: 'sale_report_confirm', quotedFee: 10_000, confirmed: true };
    const prepared = await f.player.mutation(prepareSaleReport, args);
    expect(prepared).toMatchObject({ replayed: false, report: { fee: 10_000 } });
    expect(prepared.report.contradictions).toContain('damageClass');
    expect((await f.player.mutation(prepareSaleReport, args)).replayed).toBe(true);
    await expect(f.player.mutation(prepareSaleReport, { ...args, requestId: 'sale_report_second_charge' }))
      .rejects.toThrow('BROKERAGE_REPORT_ALREADY_COMPLETED');
    expect((await f.t.run(ctx => ctx.db.get(f.ids.playerId)))?.balance).toBe(990_000);
    expect((await f.player.query(saleReportQuote, { sessionId: ready.session.id })).report.id).toBe(prepared.report.id);
    const beforeSharing = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: prepared.sessionRevision, requestId: 'sale_report_unshared_turn',
      topic: 'damage', choice: 'honest' });
    expect(beforeSharing.buyerText).not.toContain('uyuşmuyor');
    const shared = await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: prepared.sessionRevision + 1, requestId: 'sale_report_shared_turn',
      topic: 'evidence', choice: 'show_record' });
    expect(shared.buyerText).toContain('uyuşmuyor');
    expect(shared.trust).toBeLessThan(beforeSharing.trust);
  });

  it('does not charge when a seller report cannot be prepared', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_report_fail_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_report_fail_claim', claim });
    await f.t.run(ctx => ctx.db.patch(f.ids.playerId, { balance: 0 }));
    await expect(f.player.mutation(prepareSaleReport, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_report_no_balance',
      quotedFee: 10_000, confirmed: true }))
      .rejects.toThrow('BROKERAGE_INSUFFICIENT_BALANCE');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSaleSelfReports').collect())).toHaveLength(0);
    expect((await f.t.run(ctx => ctx.db.get(f.ids.playerId)))?.balance).toBe(0);
  });

  it('does not sell an incomplete seller report when the condition snapshot is missing', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_report_unknown_start',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: null, paintedParts: null, replacedParts: null,
      damagedParts: null, structuralCondition: null, airbagStatus: null,
      enginePercent: null, transmissionPercent: null };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_report_unknown_claim', claim });
    await f.t.run(async ctx => {
      const session = (await ctx.db.get(ready.session.id as Id<'brokerageSaleSessions'>))!;
      await ctx.db.patch(session._id, { vehicleSnapshot: { ...session.vehicleSnapshot, conditionKnown: false } });
    });
    expect((await f.player.query(saleReportQuote, { sessionId: ready.session.id })).available).toBe(false);
    await expect(f.player.mutation(prepareSaleReport, { sessionId: ready.session.id,
      expectedRevision: declaration.sessionRevision, requestId: 'sale_report_unknown_prepare',
      quotedFee: 10_000, confirmed: true })).rejects.toThrow('BROKERAGE_REPORT_UNAVAILABLE');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSaleSelfReports').collect())).toHaveLength(0);
    expect((await f.t.run(ctx => ctx.db.get(f.ids.playerId)))?.balance).toBe(1_000_000);
  });

  it('ends an exhausted conversation without selling, charging, or consuming a daily right', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'sale_start_repeats',
      vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: ['roof'], structuralCondition: null,
      airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const declaration = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'sale_claim_repeats', claim });
    let revision = declaration.sessionRevision, finalTurn;
    for (let index = 0; index < 4; index++) {
      finalTurn = await f.player.mutation(saleReply, { sessionId: ready.session.id,
        expectedRevision: revision, requestId: `sale_repeat_${index}`, topic: 'body', choice: 'honest' });
      revision += 1;
    }
    expect(finalTurn?.buyerLeaves).toBe(true);
    expect(finalTurn?.expression).toBe('angry');
    const state = await f.t.run(async ctx => ({
      session: await ctx.db.get(ready.session.id as Id<'brokerageSaleSessions'>), player: await ctx.db.get(f.ids.playerId),
      lock: await ctx.db.query('brokerageSaleLocks')
        .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', 'owned-car')).unique(),
      usage: await ctx.db.query('brokerageDailyUsage').collect(),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique(),
    }));
    expect(state.session?.status).toBe('buyer_left');
    expect(state.lock?.active).toBe(false);
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.vehicle?.ownerId).toBe(f.ids.playerId);
    expect(state.usage).toHaveLength(0);
  });

  it('opens one private price offer after the buyer inspection and agrees on a valid counter', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'price_start', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'none', paintedParts: [], replacedParts: [],
      damagedParts: [], structuralCondition: 'intact', airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };
    const declared = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'price_claim', claim });
    await expect(f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision, requestId: 'price_early' })).rejects.toThrow('BROKERAGE_SALE_DIALOGUE_REQUIRED');
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision, requestId: 'price_turn_1', topic: 'body', choice: 'honest' });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 1, requestId: 'price_turn_2', topic: 'mileage', choice: 'honest' });
    await expect(f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 2, requestId: 'price_before_inspection' }))
      .rejects.toThrow('BROKERAGE_INSPECTION_DECISION_REQUIRED');
    const inspection = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 2, requestId: 'price_inspection', choice: 'accept' });
    const opened = await f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: inspection.sessionRevision, requestId: 'price_open' });
    expect(opened).toMatchObject({ round: 1, outcome: 'open' });
    expect(opened.buyerPrice).toBeGreaterThan(0);
    expect(opened.buyerText).toContain(opened.buyerPrice.toLocaleString('tr-TR'));
    expect(opened).not.toHaveProperty('ceiling');
    expect(await f.player.query(currentPrice, { sessionId: ready.session.id })).toEqual(opened);
    expect(await f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: inspection.sessionRevision, requestId: 'price_open' })).toEqual(opened);
    await expect(f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: inspection.sessionRevision + 1, requestId: 'price_claim_change', claim }))
      .rejects.toThrow('BROKERAGE_SALE_PRICE_STARTED');
    const sellerPrice = Math.round(opened.buyerPrice * 1.05);
    const agreed = await f.player.mutation(counterPrice, { sessionId: ready.session.id,
      expectedRevision: inspection.sessionRevision + 1, requestId: 'price_counter', sellerPrice });
    expect(agreed).toMatchObject({ outcome: 'agreed', buyerPrice: sellerPrice });
    expect(agreed.buyerText).toContain(sellerPrice.toLocaleString('tr-TR'));
    const session = await f.t.run(ctx => ctx.db.get(ready.session.id as Id<'brokerageSaleSessions'>));
    expect(session).toMatchObject({ status: 'agreed', acceptedPrice: sellerPrice });
  });

  it('rejects an extreme counter without charging or using a right', async () => {
    const f = await fixture();
    const started = await f.player.mutation(start, { requestId: 'price2_start', vehicleGameId: 'owned-car', askingPrice: 1_600_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'none', paintedParts: [], replacedParts: [],
      damagedParts: [], structuralCondition: 'intact', airbagStatus: 'original', enginePercent: 100, transmissionPercent: 100 };
    const declared = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'price2_claim', claim });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision, requestId: 'price2_turn1', topic: 'body', choice: 'honest' });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 1, requestId: 'price2_turn2', topic: 'mileage', choice: 'honest' });
    const inspected = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 2, requestId: 'price2_inspection', choice: 'accept' });
    const opened = await f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision, requestId: 'price2_open' });
    await expect(f.player.mutation(counterPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision + 1, requestId: 'price2_invalid', sellerPrice: Number.NaN }))
      .rejects.toThrow('BROKERAGE_INVALID_COUNTER_PRICE');
    const left = await f.player.mutation(counterPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision + 1, requestId: 'price2_extreme', sellerPrice: 1_600_000 });
    expect(left.outcome).toBe('buyer_left');
    const state = await f.t.run(async ctx => ({ player: await ctx.db.get(f.ids.playerId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique(),
      usage: await ctx.db.query('brokerageDailyUsage').take(1) }));
    expect(state.player?.balance).toBe(1_000_000);
    expect(state.vehicle?.ownerId).toBe(f.ids.playerId);
    expect(state.usage).toHaveLength(0);
    expect(opened.buyerPrice).toBeLessThan(1_600_000);
  });

  it('accepts a buyer offer and transfers the car only after the seller confirms', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique();
      await ctx.db.patch(vehicle!._id, { description: 'Kazası yok, tertemiz.' });
    });
    const started = await f.player.mutation(start, { requestId: 'settle_start', vehicleGameId: 'owned-car', askingPrice: 850_000 });
    vi.setSystemTime(NOW + 60_000);
    const ready = await f.player.mutation(resume, { sessionId: started.session.id });
    const claim = { mileage: 140_000, damageClass: 'heavy', paintedParts: ['hood'], replacedParts: ['door'],
      damagedParts: ['roof'], structuralCondition: 'intact', airbagStatus: 'replaced', enginePercent: 70, transmissionPercent: 75 };
    const declared = await f.player.mutation(saveDeclaration, { sessionId: ready.session.id,
      expectedRevision: ready.session.revision, requestId: 'settle_claim', claim });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision, requestId: 'settle_turn1', topic: 'body', choice: 'honest' });
    await f.player.mutation(saleReply, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 1, requestId: 'settle_turn2', topic: 'mileage', choice: 'honest' });
    const inspected = await f.player.mutation(decideInspection, { sessionId: ready.session.id,
      expectedRevision: declared.sessionRevision + 2, requestId: 'settle_inspection', choice: 'accept' });
    const opened = await f.player.mutation(openPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision, requestId: 'settle_open' });
    const accepted = await f.player.mutation(acceptPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision + 1, requestId: 'settle_accept' });
    expect(accepted).toMatchObject({ outcome: 'agreed', buyerPrice: opened.buyerPrice });
    expect(await f.player.mutation(acceptPrice, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision + 1, requestId: 'settle_accept' })).toEqual(accepted);
    const before = await f.t.run(async ctx => ({ vehicle: await ctx.db.query('vehicles')
      .withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique(), player: await ctx.db.get(f.ids.playerId) }));
    expect(before.vehicle?.ownerId).toBe(f.ids.playerId);
    expect(before.player?.balance).toBe(1_000_000);
    const receipt = await f.player.mutation(complete, { sessionId: ready.session.id,
      expectedRevision: inspected.sessionRevision + 2, requestId: 'settle_confirm',
      quotedPrice: opened.buyerPrice, confirmed: true });
    expect(receipt.receipt.price).toBe(opened.buyerPrice);
    const after = await f.t.run(async ctx => ({ vehicle: await ctx.db.query('vehicles')
      .withIndex('by_gameId', q => q.eq('gameId', 'owned-car')).unique(), player: await ctx.db.get(f.ids.playerId),
      stock: await ctx.db.query('brokerageSystemStock').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', 'owned-car')).unique(),
      usage: await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', f.ids.playerId).eq('day', '2026-10-28')).unique() }));
    expect(after.vehicle?.ownerType).toBe('system');
    expect(after.player?.balance).toBeGreaterThanOrEqual(1_000_000 + receipt.receipt.proceeds);
    expect(after.stock?.status).toBe('blocked');
    expect(after.usage?.sellCompleted).toBe(1);
    await f.t.run(async ctx => {
      const condition = await ctx.db.query('vehicleConditions')
        .withIndex('by_vehicle', q => q.eq('vehicleGameId', 'owned-car')).unique();
      await ctx.db.patch(condition!._id, { damagedParts: [], damageClass: 'light',
        drivability: 'drivable', damageRecord: 120_000 });
      await ctx.db.patch(after.stock!._id, { status: 'pending', eligibleAt: NOW + 2 * 60 * 60 * 1000 });
    });
    await expect(f.t.query(stockAdminList, { status: 'pending' })).rejects.toThrow();
    const authSessionId = await f.t.run(async ctx => {
      await ctx.db.patch(f.ids.playerId, { role: 'admin' });
      const authSessionId = await ctx.db.insert('authSessions', { userId: f.ids.userId,
        expirationTime: NOW + 10 * 60 * 60 * 1000 });
      await ctx.db.insert('adminWebSessions', { playerId: f.ids.playerId, authSessionId,
        verifiedAt: NOW, verifiedUntil: NOW + 10 * 60 * 60 * 1000 });
      return authSessionId;
    });
    const admin = f.t.withIdentity({ subject: `${f.ids.userId}|${authSessionId}` });
    await expect(f.t.query(recentStats, {})).rejects.toThrow();
    expect(await admin.query(recentStats, {})).toMatchObject({
      buy: { recent: 0, completed: 0 }, sell: { recent: 1, completed: 1,
        active: 0, endedWithoutTrade: 0 },
    });
    expect(await admin.query(stockAdminList, { status: 'pending' })).toHaveLength(1);
    const deferred = await admin.mutation(stockAdminManage, { id: after.stock!._id,
      action: 'defer', deferHours: 24 });
    expect(deferred.eligibleAt).toBe(NOW + 60_000 + 24 * 60 * 60 * 1000);
    expect((await admin.mutation(stockAdminManage, { id: after.stock!._id,
      action: 'block' })).status).toBe('blocked');
    expect((await admin.mutation(stockAdminManage, { id: after.stock!._id,
      action: 'unblock' })).status).toBe('pending');
    expect(await f.t.mutation(publishDueStock, {})).toBe(0);
    vi.setSystemTime(NOW + 2 * 60 * 60 * 1000);
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings, saleStockEnabled: false } });
    });
    expect(await f.t.mutation(publishDueStock, {})).toBe(0);
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings,
        saleStockEnabled: true, saleStockDailyLimit: 0 } });
    });
    expect(await f.t.mutation(publishDueStock, {})).toBe(0);
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings,
        saleStockDailyLimit: 1, saleStockMaxDamageClass: 'none', saleStockListingPercent: 110 } });
    });
    await admin.mutation(stockAdminManage, { id: after.stock!._id, action: 'publish' });
    expect(await f.t.mutation(publishDueStock, { stockId: after.stock!._id })).toBe(0);
    expect((await f.t.run(ctx => ctx.db.get(after.stock!._id)))?.status).toBe('blocked');
    await f.t.run(async ctx => {
      const control = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      const settings = await ctx.db.get(control!.settingsVersionId);
      await ctx.db.patch(settings!._id, { settings: { ...settings!.settings,
        saleStockMaxDamageClass: 'light' } });
    });
    await admin.mutation(stockAdminManage, { id: after.stock!._id, action: 'unblock' });
    await admin.mutation(stockAdminManage, { id: after.stock!._id, action: 'publish' });
    expect(await f.t.mutation(publishDueStock, { stockId: after.stock!._id })).toBe(1);
    expect(await f.t.mutation(publishDueStock, {})).toBe(0);
    const published = await f.t.run(async ctx => ({ listing: await ctx.db.query('listings')
      .withIndex('by_gameId', q => q.eq('gameId', `BROKERAGE-MARKET-${ready.session.id}`)).unique(),
      stock: await ctx.db.get(after.stock!._id) }));
    expect(published.listing).toMatchObject({ sellerType: 'system', status: 'active', price: 880_000,
      description: 'Araç kondisyonu sistem kayıtlarından alınmıştır.',
      sellerDeclaration: { damageRecordClaim: 120_000 } });
    expect(published.stock?.status).toBe('listed');
  });
});
