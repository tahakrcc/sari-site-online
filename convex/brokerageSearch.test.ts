import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from './_generated/dataModel';
import type * as brokerage from './brokerage';
import type * as admin from './brokerageSearchAdmin';
import schema from './schema';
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
const candidateCatalogPaged = makeFunctionReference<'query', FunctionArgs<Api['brokerageSearchAdmin']['candidateCatalogPaged']>,
  FunctionReturnType<Api['brokerageSearchAdmin']['candidateCatalogPaged']>>('brokerageSearchAdmin:candidateCatalogPaged');
const NOW = 1_800_000_000_000;
const preferences = { budgetMin: 0, budgetMax: 1_000_000, vehicleType: 'any' as const, condition: 'mixed' as const };
const truth = { floorPrice: 610_000, referenceValue: 680_000, honesty: 30, patience: 70,
  trueMileage: 248_000, currentDamageClass: 'none' as const, worstHistoricalDamageClass: 'total_loss' as const,
  hasTotalLossHistory: true, structuralCondition: 'repaired' as const, airbagCondition: 'replaced' as const,
  enginePercent: 80, transmissionPercent: 90, bodyPercent: 95, paintedParts: [], replacedParts: ['hood'], damagedParts: [], repairCost: 0 };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllTimers(); vi.useRealTimers(); });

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

describe('Simsarlık gerçek ücretsiz arama', () => {
  test('yönetici katalogdaki 250. modelden sonrasına da ulaşabilir', async () => {
    const f = await fixture(false);
    for (let batch = 0; batch < 3; batch++) {
      await f.t.run(async ctx => {
        for (let i = 0; i < 85; i++) await ctx.db.insert('vehicleCatalog', {
          brand: 'Test', model: `Model-${batch}-${i}`, model3d: 'pejo-301', category: 'Otomobil',
          bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
          baseMarketValue: 900_000, yearsData: [{ year: 2025, marketValue: 900_000 }], createdAt: NOW,
        });
      });
    }
    let cursor: string | null = null;
    const models: string[] = [];
    do {
      const page: FunctionReturnType<Api['brokerageSearchAdmin']['candidateCatalogPaged']> =
        await f.adminClient.query(candidateCatalogPaged, { paginationOpts: { numItems: 80, cursor } });
      models.push(...page.page.map(row => row.model));
      cursor = page.isDone ? null : page.continueCursor;
    } while (cursor);
    expect(models).toContain('Model-2-84');
    expect(models.length).toBe(256);
  });
  test('yeni normal arama görülen adayın tekrar ağırlığını azaltır, eski isteği değiştirmez', async () => {
    const f = await fixture(), first = await start(f);
    vi.setSystemTime(NOW + 60_000);
    await f.player.mutation(mq('resume'), {});
    await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 1, requestId: 'skip_seen_car' });
    const newCandidate = await f.t.run(async ctx => {
      const old = (await ctx.db.get(f.candidateId))!;
      const { _id, _creationTime, ...fields } = old;
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Hyundo', model: 'i20', model3d: 'hyundo-i20', category: 'Otomobil', bodyType: 'Hatchback',
        defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 800_000, createdAt: NOW });
      const id = await ctx.db.insert('brokerageCandidates', { ...fields, catalogId, model3d: 'hyundo-i20', claim: { ...old.claim, brand: 'Hyundo', model: 'i20' } });
      const control = (await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique())!;
      await ctx.db.patch(control._id, { candidateIds: [f.candidateId, id] });
      return id;
    });
    vi.setSystemTime(NOW + 120_000);
    vi.spyOn(Math, 'random').mockReturnValue(0.3); // Unadjusted equal weights would choose the old car.
    const next = await start(f, 'variety_new_search');
    expect((await f.t.run(ctx => ctx.db.get(next.session.sessionId)))?.candidateId).toBe(newCandidate);
    expect((await start(f)).session.sessionId).toBe(first.session.sessionId);
    expect((await start(f, 'variety_new_search')).session.sessionId).toBe(next.session.sessionId);
  });
  test('satıcı görseli kişilikten bağımsız seçilir ve aktif görüşmede sabit kalır', async () => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const row = (await ctx.db.get(f.ids.contentVersionId))!;
      await ctx.db.patch(row._id, { content: { ...row.content!, visualKey: 'kemal' } });
    });
    const first = await start(f);
    const snapshot = () => f.t.run(ctx => ctx.db.get(first.session.sessionId));
    expect((await snapshot())?.sellerVisualKey).toBe('kemal');
    await f.t.run(async ctx => {
      const row = (await ctx.db.get(f.ids.contentVersionId))!;
      await ctx.db.patch(row._id, { content: { ...row.content!, visualKey: 'emre', personality: 'hurried' } });
    });
    expect((await start(f, 'same_active_search')).session.sessionId).toBe(first.session.sessionId);
    expect((await snapshot())?.sellerVisualKey).toBe('kemal');
  });
  test('görsel seçilmemiş eski içerikler mevcut eşleşmeyle çalışır', async () => {
    const f = await fixture(), result = await start(f);
    expect((await f.t.run(ctx => ctx.db.get(result.session.sessionId)))?.sellerVisualKey).toBe('murat');
  });
  test('kontrol kaydı yoksa özellik kapalıdır', async () => {
    const f = await fixture(false);
    expect(await f.player.query(current, {})).toMatchObject({ enabled: false, activeSession: null });
    expect(await f.player.mutation(mq('start'), { requestId: 'start_closed', preferences })).toMatchObject({ ok: false, reason: 'disabled', serverNow: NOW });
  });
  test('araç ve gerçeklik bir kez sabitlenir; para veya gerçek araç oluşturulmaz', async () => {
    const f = await fixture(), started = await start(f);
    expect(started).toMatchObject({ ok: true, replayed: false, serverNow: NOW, session: { status: 'searching', searchStartedAt: NOW, searchReadyAt: NOW + 60_000, claim: null, model3d: null } });
    const state = await f.t.run(async ctx => ({
      player: await ctx.db.get(f.ids.player.playerId), vehicles: await ctx.db.query('vehicles').take(2),
      secret: await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', started.session.sessionId)).unique(),
    }));
    expect(state.player?.balance).toBe(1_000_000); expect(state.vehicles).toHaveLength(0);
    expect(state.secret).toMatchObject({ trueMileage: 248_000, hasTotalLossHistory: true });
    expect(JSON.stringify(started)).not.toMatch(/248000|610000|total_loss|hasTotalLossHistory|candidateId|contentVersionId/);
  });
  test('normal tercihi pert geçmişini elemez; sadece satıcı etiketiyle eşleşir', async () => {
    const f = await fixture();
    const result = await f.player.mutation(mq('start'), { requestId: 'normal_risk', preferences: { ...preferences, condition: 'normal' } });
    expect(result.ok).toBe(true);
  });
  test('aynı anahtar tekrarında ve farklı cihazda yeni anahtarla aynı aktif sonuç gelir', async () => {
    const f = await fixture(), first = await start(f);
    const replay = await start(f);
    const secondDevice = f.t.withIdentity({ subject: f.ids.player.userId });
    const alias = await secondDevice.mutation(mq('start'), { requestId: 'second_device', preferences: { ...preferences, budgetMax: 900_000 } });
    expect(replay).toMatchObject({ replayed: true, session: { sessionId: first.session.sessionId } });
    expect(alias).toMatchObject({ ok: true, replayed: true, session: { sessionId: first.session.sessionId } });
    expect(await f.player.mutation(mq('start'), { requestId: 'start_0001', preferences: { ...preferences, budgetMax: 900_000 } })).toMatchObject({ ok: false, reason: 'request_conflict' });
    expect(await f.t.run(ctx => ctx.db.query('brokerageSessions').withIndex('by_playerId_and_createdAt', q => q.eq('playerId', f.ids.player.playerId)).take(5))).toHaveLength(1);
  });
  test('eşzamanlı iki başlangıç tek aktif kayıt üretir', async () => {
    const f = await fixture();
    const [one, two] = await Promise.all([start(f, 'parallel_one'), start(f, 'parallel_two')]);
    expect(one.session.sessionId).toBe(two.session.sessionId);
  });
  test('bütçe ve türde havuz yoksa anlaşılır hata; geçersiz tercih reddedilir', async () => {
    const f = await fixture();
    expect(await f.player.mutation(mq('start'), { requestId: 'empty_budget', preferences: { ...preferences, budgetMax: 1 } })).toMatchObject({ ok: false, reason: 'no_pool' });
    expect(await f.player.mutation(mq('start'), { requestId: 'empty_type', preferences: { ...preferences, vehicleType: 'suv' } })).toMatchObject({ ok: false, reason: 'no_pool' });
    expect(await f.player.mutation(mq('start'), { requestId: 'invalid_budget', preferences: { ...preferences, budgetMin: -1 } })).toMatchObject({ ok: false, reason: 'invalid_preferences' });
    expect(await f.player.query(current, {})).toMatchObject({ availablePreferences: { vehicleTypes: ['car'], conditions: ['normal'] }, activeSession: null });
  });
  test('altıncı beceri başlangıçta sabitlenir ve normal aramayı hızlandırır', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.insert('brokeragePlayers', { playerId: f.ids.player.playerId, skills: { ...INITIAL_BROKERAGE_SKILLS, connections: 10 }, revision: 0, cooldownUntil: 0, updatedAt: NOW }));
    const result = await start(f);
    expect(result.session.searchReadyAt).toBe(NOW + 43_800);
    await f.t.run(async ctx => {
      const state = (await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.ids.player.playerId)).unique())!;
      await ctx.db.patch(state._id, { skills: INITIAL_BROKERAGE_SKILLS });
    });
    expect((await start(f)).session.searchReadyAt).toBe(NOW + 43_800);
  });
});

describe('Arka plan, tekrar ve süre sınırları', () => {
  test('zamanlanmış tamamlama ve sonlandırma çalışır; yinelenen işler süreyi uzatmaz', async () => {
    const f = await fixture(), first = await start(f);
    await vi.advanceTimersByTimeAsync(60_000);
    await f.t.finishInProgressScheduledFunctions();
    expect(await f.player.query(current, {})).toMatchObject({ activeSession: { status: 'found', claim: { mileage: 148_000 }, model3d: 'pejo-301' } });
    await f.t.mutation(mq('reconcileScheduled'), { sessionId: first.session.sessionId });
    expect((await f.player.query(current, {})).activeSession?.revision).toBe(1);
    await vi.advanceTimersByTimeAsync(3_600_000);
    await f.t.finishInProgressScheduledFunctions();
    expect(await f.player.query(current, {})).toMatchObject({ activeSession: null, lastSession: { status: 'expired' }, cooldownUntil: NOW + 3_720_000 });
    await f.t.mutation(mq('reconcileScheduled'), { sessionId: first.session.sessionId });
    expect((await f.player.query(current, {})).lastSession?.revision).toBe(2);
  });
  test('geciken işler dönüşte düzelir; ziyaret süresi yeniden başlamaz', async () => {
    const f = await fixture(), first = await start(f);
    vi.setSystemTime(NOW + 120_000); // Move clock without executing timers: delayed scheduler.
    const resumed = await f.player.mutation(mq('resume'), {});
    expect(resumed).toMatchObject({ serverNow: NOW + 120_000, session: { status: 'found', opportunityExpiresAt: first.session.opportunityExpiresAt } });
    vi.setSystemTime(NOW + 4_000_000);
    expect(await f.player.mutation(mq('resume'), {})).toMatchObject({ session: { status: 'expired' } });
    expect((await f.player.query(current, {})).cooldownUntil).toBe(first.session.opportunityExpiresAt + 60_000);
  });
  test('son süreden sonra ilk dönüş gizli sonucu açmadan sona erer', async () => {
    const f = await fixture(), first = await start(f);
    vi.setSystemTime(first.session.opportunityExpiresAt);
    expect(await f.player.mutation(mq('resume'), {})).toMatchObject({ session: { status: 'expired', claim: null, model3d: null } });
  });
  test('arama iptali bekleme başlatır; eski işler sonucu diriltemez', async () => {
    const f = await fixture(), first = await start(f);
    await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'cancel_first' });
    expect(await f.player.mutation(mq('start'), { requestId: 'too_early_start', preferences })).toMatchObject({ ok: false, reason: 'cooldown', retryAt: NOW + 60_000 });
    await vi.advanceTimersByTimeAsync(60_000); await f.t.finishInProgressScheduledFunctions();
    expect((await f.player.query(current, {})).lastSession?.status).toBe('cancelled');
    const retry = await start(f); // Lost response retry, not a new search.
    expect(retry).toMatchObject({ replayed: true, session: { sessionId: first.session.sessionId, status: 'cancelled' } });
    const next = await start(f, 'genuinely_new');
    expect(next.session.sessionId).not.toBe(first.session.sessionId);
  });
  test('bulunma/iptal yarışında eski revizyon reddedilir; tekrar ödeme/iptal yok', async () => {
    const f = await fixture(), first = await start(f);
    vi.setSystemTime(NOW + 60_000);
    await f.player.mutation(mq('resume'), {});
    await expect(f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'cancel_race' })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    const cancelled = await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 1, requestId: 'cancel_race' });
    expect(cancelled.session.status).toBe('cancelled');
    expect(await f.player.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 1, requestId: 'cancel_race' })).toMatchObject({ replayed: true });
  });
  test('bakım yalnız yeni aramaları durdurur; devam eden ve cevabı kaybolmuş arama sürer', async () => {
    const f = await fixture(), first = await start(f);
    await f.adminClient.mutation(am('saveControl'), { expectedRevision: 1, enabled: true, pauseNewSearches: true, settingsVersionId: f.ids.settingsVersionId, candidateIds: [f.candidateId] });
    expect(await start(f)).toMatchObject({ session: { sessionId: first.session.sessionId }, replayed: true });
    expect(await f.t.withIdentity({ subject: f.ids.other.userId }).mutation(mq('start'), { requestId: 'other_maintenance', preferences })).toMatchObject({ ok: false, reason: 'maintenance' });
    vi.setSystemTime(NOW + 60_000);
    expect(await f.player.mutation(mq('resume'), {})).toMatchObject({ session: { status: 'found' } });
  });
  test('kaynak değişse bile mevcut oturumun araç ve gerçekliği değişmez', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.patch(f.candidateId, { truth: { ...truth, recordedHistory: { worstDamageClass: 'total_loss', hasTotalLossHistory: true },
      visibleDamagedParts: [], drivability: 'drivable' } }));
    const first = await start(f);
    await f.t.run(ctx => ctx.db.patch(f.candidateId, { truth: { ...truth, trueMileage: 999_999 } }));
    await f.t.run(ctx => ctx.db.patch(f.ids.catalogId, { model3d: 'different-model' }));
    vi.setSystemTime(NOW + 60_000);
    const resumed = await f.player.mutation(mq('resume'), {});
    expect(resumed.session?.model3d).toBe('pejo-301');
    const secret = await f.t.run(ctx => ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', first.session.sessionId)).unique());
    expect(secret?.trueMileage).toBe(248_000);
    expect(secret).toMatchObject({ recordedHistory: { worstDamageClass: 'total_loss', hasTotalLossHistory: true }, visibleDamagedParts: [], drivability: 'drivable' });
  });
});

describe('Arama güvenlik ve havuz korumaları', () => {
  test('başka oyuncu devam/iptal yapamaz; istemci saat argümanı kabul edilmez', async () => {
    const f = await fixture(), first = await start(f), other = f.t.withIdentity({ subject: f.ids.other.userId });
    await expect(other.mutation(mq('resume'), { sessionId: first.session.sessionId })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(other.mutation(mq('cancel'), { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'other_cancel' })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.player.mutation(mq('resume'), { sessionId: first.session.sessionId, now: NOW + 999_999 } as FunctionArgs<Api['brokerage']['resume']>)).rejects.toThrow();
    await expect(f.t.mutation(mq('start'), { requestId: 'anonymous_start', preferences })).rejects.toThrow();
  });
  test('normal oyuncu havuz veya özelliği yönetemez; çelişkili gerçeklik kabul edilmez', async () => {
    const f = await fixture();
    await expect(f.player.mutation(am('addCandidate'), f.candidateArgs)).rejects.toThrow('admin');
    await expect(f.adminClient.mutation(am('addCandidate'), { ...f.candidateArgs, truth: { ...truth, hasTotalLossHistory: false } })).rejects.toThrow('BROKERAGE_INVALID_TRUTH');
    await expect(f.adminClient.mutation(am('saveControl'), { expectedRevision: 1, enabled: true, pauseNewSearches: false, settingsVersionId: f.ids.settingsVersionId, candidateIds: [] })).rejects.toThrow('BROKERAGE_EMPTY_POOL');
    await expect(f.adminClient.mutation(am('saveControl'), { expectedRevision: 0, enabled: true, pauseNewSearches: false, settingsVersionId: f.ids.settingsVersionId, candidateIds: [f.candidateId] })).rejects.toThrow('BROKERAGE_STALE_REVISION');
  });
  test('bozuk havuz teknik hata döndürür, kayıt/ücret/hak oluşturmaz', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.delete(f.candidateId));
    expect(await f.player.mutation(mq('start'), { requestId: 'broken_pool', preferences })).toMatchObject({ ok: false, reason: 'configuration_error' });
    expect((await f.player.query(current, {})).activeSession).toBeNull();
    expect((await f.t.run(ctx => ctx.db.get(f.ids.player.playerId)))?.balance).toBe(1_000_000);
  });
  test('hız sınırı yeni istek spamini engeller ama kaybolan cevap tekrarını bozmaz', async () => {
    const f = await fixture();
    const first = await start(f);
    for (let n = 1; n < 30; n++) await start(f, `alias_request_${n}`);
    expect(await f.player.mutation(mq('start'), { requestId: 'rate_limited_next', preferences })).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect((await start(f)).session.sessionId).toBe(first.session.sessionId);
  });
  test('128 karakterlik geçerli iptal anahtarı ad alanıyla da tekrar güvenlidir', async () => {
    const f = await fixture(), first = await start(f);
    const args = { sessionId: first.session.sessionId, expectedRevision: 0, requestId: 'x'.repeat(128) };
    expect(await f.player.mutation(mq('cancel'), args)).toMatchObject({ replayed: false, session: { status: 'cancelled' } });
    expect(await f.player.mutation(mq('cancel'), args)).toMatchObject({ replayed: true });
  });
  test('havuz bozulsa da mevcut ayar durdurulur; tekrar açmak tam doğrulama ister', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.delete(f.candidateId));
    const config = { settingsVersionId: f.ids.settingsVersionId, candidateIds: [f.candidateId] };
    await f.adminClient.mutation(am('saveControl'), { ...config, expectedRevision: 1, enabled: true, pauseNewSearches: true });
    expect((await f.player.query(current, {})).pauseNewSearches).toBe(true);
    await f.adminClient.mutation(am('saveControl'), { ...config, expectedRevision: 2, enabled: false, pauseNewSearches: false });
    expect((await f.player.query(current, {})).enabled).toBe(false);
    await expect(f.adminClient.mutation(am('saveControl'), { ...config, expectedRevision: 3, enabled: true, pauseNewSearches: false })).rejects.toThrow('BROKERAGE_MISSING_CANDIDATE');
  });
});
