import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { beforeEach, afterEach, describe, expect, test, vi } from 'vitest';
import type * as inspections from './brokerageInspections';
import type * as negotiations from './brokerageNegotiation';
import schema from './schema';
import { modules } from './test.setup';
import { DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS, validateBrokerageTruth } from './lib/brokerage';
import { brokeragePersonalityTemplate } from './lib/brokerageNegotiation';
import { brokerageInspectionFee, type InspectionKind } from './lib/brokerageInspection';
import * as trade from './lib/trade';
import * as negotiationRules from './lib/brokerageNegotiation';

type Api = ApiFromModules<{ brokerageInspections: typeof inspections; brokerageNegotiation: typeof negotiations }>;
function m<K extends 'start' | 'resume' | 'completeScheduled'>(name: K) { return makeFunctionReference<'mutation', FunctionArgs<Api['brokerageInspections'][K]>, FunctionReturnType<Api['brokerageInspections'][K]>>(`brokerageInspections:${name}`); }
function q<K extends 'quote' | 'reports'>(name: K) { return makeFunctionReference<'query', FunctionArgs<Api['brokerageInspections'][K]>, FunctionReturnType<Api['brokerageInspections'][K]>>(`brokerageInspections:${name}`); }
const begin = makeFunctionReference<'mutation', FunctionArgs<Api['brokerageNegotiation']['beginConversation']>, FunctionReturnType<Api['brokerageNegotiation']['beginConversation']>>('brokerageNegotiation:beginConversation');
const choice = makeFunctionReference<'mutation', FunctionArgs<Api['brokerageNegotiation']['selectChoice']>, FunctionReturnType<Api['brokerageNegotiation']['selectChoice']>>('brokerageNegotiation:selectChoice');
const history = makeFunctionReference<'query', FunctionArgs<Api['brokerageNegotiation']['history']>, FunctionReturnType<Api['brokerageNegotiation']['history']>>('brokerageNegotiation:history');
const appeal = makeFunctionReference<'mutation', FunctionArgs<Api['brokerageNegotiation']['appealInspection']>, FunctionReturnType<Api['brokerageNegotiation']['appealInspection']>>('brokerageNegotiation:appealInspection');
const NOW = 1_800_000_000_000;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllTimers(); vi.useRealTimers(); });

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {}), otherUser = await ctx.db.insert('users', {});
    const base = { role: 'player' as const, displayName: 'Simsar', username: 'simsar', avatarInitials: 'SS', city: 'İstanbul', balance: 1_000_000,
      xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW };
    const playerId = await ctx.db.insert('players', { ...base, userId });
    await ctx.db.insert('players', { ...base, username: 'other', userId: otherUser });
    const content = brokeragePersonalityTemplate('experienced');
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', { version: 1, status: 'published', publishedAt: NOW,
      settings: DEFAULT_BROKERAGE_SETTINGS, createdAt: NOW, createdBy: playerId });
    const contentVersionId = await ctx.db.insert('brokerageContentVersions', { key: 'murat', version: 1, status: 'published', publishedAt: NOW,
      content, npcName: 'Murat', locationName: 'Sanayi', createdAt: NOW, createdBy: playerId });
    const sessionId = await ctx.db.insert('brokerageSessions', { playerId, status: 'found', revision: 1, foundAt: NOW, settingsVersionId, contentVersionId,
      settingsSnapshot: DEFAULT_BROKERAGE_SETTINGS, pool: 'normal', searchConnectionsLevel: 1, createdAt: NOW, updatedAt: NOW,
      searchReadyAt: NOW, opportunityExpiresAt: NOW + 3600_000, turn: 0, offerEnabled: false, inspectionStatus: 'idle', sellerName: 'Murat', locationName: 'Sanayi',
      claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148_000, fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760_000 } });
    const secretId = await ctx.db.insert('brokerageSessionSecrets', { sessionId, playerId, floorPrice: 610_000, referenceValue: 680_000,
      honesty: 30, patience: 100, trueMileage: 248_000, currentDamageClass: 'none', worstHistoricalDamageClass: 'total_loss',
      hasTotalLossHistory: true, structuralCondition: 'repaired', airbagCondition: 'replaced', enginePercent: 80, transmissionPercent: 90,
      bodyPercent: 95, paintedParts: [], replacedParts: ['hood'], damagedParts: [], repairCost: 0, fixedAt: NOW });
    await ctx.db.insert('brokeragePlayers', { playerId, skills: INITIAL_BROKERAGE_SKILLS, activeSessionId: sessionId, revision: 0, cooldownUntil: 0, updatedAt: NOW });
    return { userId, otherUser, playerId, sessionId, secretId, contentVersionId };
  });
  const owner = t.withIdentity({ subject: ids.userId });
  await owner.mutation(begin, { sessionId: ids.sessionId, expectedRevision: 1, requestId: 'begin_inspection' });
  await owner.mutation(choice, { sessionId: ids.sessionId, expectedRevision: 2, requestId: 'price_inspection', choiceId: 'direct' });
  return { t, ...ids, owner, other: t.withIdentity({ subject: ids.otherUser }) };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function start(f: Fixture, kind: InspectionKind, requestId = `start_${kind}`) {
  const quote = await f.owner.query(q('quote'), { sessionId: f.sessionId, kind });
  const args = { sessionId: f.sessionId, kind, expectedRevision: quote.revision, requestId, quotedFee: quote.fee, confirmed: true as const };
  return { args, result: await f.owner.mutation(m('start'), args) };
}

describe('Simsarlık bulgu ve ekspertiz', () => {
  test.each([true, false])('yumuşak ret için tek ikna başvurusu, sonuç=%s, snapshot ve tekrar güvenliği', async approved => {
    const f = await fixture();
    await f.t.run(async ctx => {
      const version = (await ctx.db.get(f.contentVersionId))!;
      await ctx.db.patch(version._id, { content: { ...version.content!, inspectionPolicy: 'soft_refusal' } });
      const state = (await ctx.db.query('brokeragePlayers').withIndex('by_playerId', x => x.eq('playerId', f.playerId)).unique())!;
      await ctx.db.patch(state._id, { skills: { ...state.skills, persuasion: 10 } });
    });
    const roll = vi.spyOn(negotiationRules, 'inspectionAppealSucceeds').mockReturnValue(approved);
    const args = { sessionId: f.sessionId, expectedRevision: 3, requestId: 'appeal_first' };
    expect(await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' })).toMatchObject({ permitted: false, appealAvailable: true, appealResult: null });
    await expect(f.other.mutation(appeal, args)).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    const first = await f.owner.mutation(appeal, args);
    expect(first.session.turn).toBe(2);
    expect(roll).toHaveBeenCalledWith(String(f.sessionId), 1);
    roll.mockReturnValue(!approved);
    expect(await f.owner.mutation(appeal, args)).toMatchObject({ replayed: true, session: { revision: first.session.revision } });
    expect(roll).toHaveBeenCalledTimes(1);
    expect(await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' })).toMatchObject({ permitted: approved, appealAvailable: false, appealResult: approved ? 'approved' : 'declined' });
    await expect(f.owner.mutation(appeal, { ...args, expectedRevision: first.session.revision, requestId: 'appeal_again' })).rejects.toThrow('BROKERAGE_INSPECTION_APPEAL_USED');
    expect(await f.owner.query(q('reports'), { sessionId: f.sessionId })).toEqual([]);
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
    if (approved) expect((await start(f, 'comprehensive')).result.inspection?.status).toBe('pending');
    else await expect(start(f, 'comprehensive')).rejects.toThrow('BROKERAGE_INSPECTION_REFUSED');
  });
  test('kesin ret, eski tur, süresi geçmiş ve son tur ikna ile aşılamaz', async () => {
    const f = await fixture(), args = { sessionId: f.sessionId, expectedRevision: 3, requestId: 'appeal_guards' };
    await f.t.run(async ctx => {
      const version = (await ctx.db.get(f.contentVersionId))!;
      await ctx.db.patch(version._id, { content: { ...version.content!, inspectionPolicy: 'denied' } });
    });
    await expect(f.owner.mutation(appeal, args)).rejects.toThrow('BROKERAGE_INSPECTION_APPEAL_NOT_AVAILABLE');
    await f.t.run(async ctx => { const version = (await ctx.db.get(f.contentVersionId))!;
      await ctx.db.patch(version._id, { content: { ...version.content!, inspectionPolicy: 'soft_refusal' } }); });
    await expect(f.owner.mutation(appeal, { ...args, expectedRevision: 2 })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { turn: 7 }));
    await expect(f.owner.mutation(appeal, args)).rejects.toThrow('BROKERAGE_INSUFFICIENT_TURNS');
    vi.setSystemTime(NOW + 600000);
    expect(await f.owner.mutation(appeal, args)).toMatchObject({ session: { status: 'expired' } });
    expect((await f.t.run(ctx => ctx.db.get(f.secretId)))?.inspectionAppeal).toBeUndefined();
  });
  test('ücret yalnız halka açık başlangıç fiyatı bandından gelir; gizli değer değişse bile değişmez', async () => {
    for (const [price, band] of [[1, 1], [500000, 1], [500001, 2], [1000000, 2], [1000001, 3], [1500000, 3], [1500001, 4], [2000000, 4], [2000001, 5], [Number.MAX_SAFE_INTEGER, 5]]) {
      expect(brokerageInspectionFee('records', price)).toBe(band * 1000);
      expect(brokerageInspectionFee('comprehensive', price)).toBe(band * 5000);
      expect(brokerageInspectionFee('visual', price)).toBe(0);
    }
    const f = await fixture(), before = await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' });
    await f.t.run(ctx => ctx.db.patch(f.secretId, { referenceValue: 100000 }));
    expect((await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' })).fee).toBe(before.fee);
    expect(negotiationRules.inspectionAppealSucceeds('fixed-session', 3)).toBe(negotiationRules.inspectionAppealSucceeds('fixed-session', 3));
  });
  test('ücret yazıldıktan sonraki teknik hata bütün para/XP/rapor işlemini geri alır', async () => {
    const f = await fixture(); await start(f, 'comprehensive'); vi.setSystemTime(NOW + 15000);
    vi.spyOn(trade, 'notifyLevelUp').mockRejectedValueOnce(new Error('AFTER_DEBIT_FAILURE'));
    await expect(f.owner.mutation(m('resume'), { sessionId: f.sessionId, kind: 'comprehensive' })).rejects.toThrow('AFTER_DEBIT_FAILURE');
    expect(await f.t.run(ctx => ctx.db.get(f.playerId))).toMatchObject({ balance: 1_000_000, xp: 0 });
    expect((await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0]).toMatchObject({ status: 'pending', chargedFee: 0, report: null });
    expect(await f.owner.mutation(m('resume'), { sessionId: f.sessionId, kind: 'comprehensive' })).toMatchObject({ inspection: { status: 'completed', chargedFee: 10000 } });
  });
  test('başka istek kimlikleriyle eşzamanlı iki paket tek bekleyen işlem üretir', async () => {
    const f = await fixture(), base = { sessionId: f.sessionId, expectedRevision: 3, confirmed: true as const };
    const results = await Promise.allSettled([
      f.owner.mutation(m('start'), { ...base, kind: 'records', quotedFee: 2000, requestId: 'parallel_records' }),
      f.owner.mutation(m('start'), { ...base, kind: 'comprehensive', quotedFee: 10000, requestId: 'parallel_full' }),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await f.owner.query(q('reports'), { sessionId: f.sessionId })).toHaveLength(1);
  });
  test('iptal sonrası yeni deneme eski zamanlayıcıdan etkilenmez', async () => {
    const f = await fixture(), first = await start(f, 'records');
    await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 0 }));
    await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 1_000_000 }));
    const retry = await start(f, 'records', 'retry_records_new');
    await f.t.mutation(m('completeScheduled'), { inspectionId: first.result.inspection!.id, attempt: 1 });
    expect((await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0].status).toBe('pending');
    await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    expect((await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0]).toMatchObject({ id: retry.result.inspection!.id, status: 'completed', chargedFee: 2000 });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(998000);
  });
  test('beklerken hesap engellenirse ücret alınmadan kapanır', async () => {
    const f = await fixture(); await start(f, 'records');
    await f.t.run(ctx => ctx.db.patch(f.playerId, { banPermanent: true }));
    await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    await expect(f.owner.query(q('reports'), { sessionId: f.sessionId })).rejects.toThrow('askıya');
    expect(await f.t.run(ctx => ctx.db.query('brokerageInspections').withIndex('by_sessionId_and_kind', x => x.eq('sessionId', f.sessionId).eq('kind', 'records')).unique()))
      .toMatchObject({ status: 'cancelled', chargedFee: 0 });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
  });
  test('onay öncesi ücret ve kapsam; tam rapor ve ücret aynı işlemde, tekrar ücretsiz', async () => {
    const f = await fixture();
    const quote = await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' });
    expect(quote).toMatchObject({ fee: 10000, durationMs: 15000, permitted: true, existing: null });
    expect(JSON.stringify(quote)).not.toMatch(/248000|floorPrice|referenceValue|"hasTotalLossHistory":true/);
    const s = await start(f, 'comprehensive');
    expect(s.result.inspection).toMatchObject({ status: 'pending', report: null, chargedFee: 0 });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
    await vi.advanceTimersByTimeAsync(15000); await f.t.finishInProgressScheduledFunctions();
    const completed = await f.owner.mutation(m('resume'), { sessionId: f.sessionId, kind: 'comprehensive' });
    expect(completed.inspection).toMatchObject({ status: 'completed', chargedFee: 10000, report: {
      trueMileage: 248_000, hasTotalLossHistory: true, worstHistoricalDamageClass: 'total_loss', currentDamageClass: 'none', structuralCondition: 'repaired', drivability: null } });
    const balance = (await f.t.run(ctx => ctx.db.get(f.playerId)))!.balance;
    expect(balance).toBe(990000);
    expect(await f.owner.mutation(m('start'), s.args)).toMatchObject({ replayed: true, inspection: { status: 'completed' } });
    const receiptsBefore = await f.t.run(ctx => ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_toRevision', x => x.eq('sessionId', f.sessionId)).take(20));
    await start(f, 'comprehensive', 'new_key_same_scope');
    const receiptsAfter = await f.t.run(ctx => ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_toRevision', x => x.eq('sessionId', f.sessionId)).take(20));
    expect(receiptsAfter).toEqual(receiptsBefore);
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(balance);
    expect(JSON.stringify(completed)).not.toMatch(/floorPrice|referenceValue|honesty|patience|negotiation/);
    const option = completed.session.conversation?.choices.find(c => c.id === 'explain');
    expect(option?.enabled).toBe(true);
    await f.owner.mutation(choice, { sessionId: f.sessionId, expectedRevision: completed.session.revision, requestId: 'use_real_report', choiceId: 'explain' });
    expect((await f.t.run(ctx => ctx.db.get(f.secretId)))?.trueMileage).toBe(248_000);
  });
  test('görsel inceleme ücretsiz ve anlık; eksik kayıt veya alan temiz sayılmaz', async () => {
    const f = await fixture(), visual = await start(f, 'visual');
    expect(visual.result.inspection).toMatchObject({ status: 'completed', chargedFee: 0, report: { damagedParts: null, currentDamageClass: null, hasTotalLossHistory: null } });
    const records = await start(f, 'records'); expect(records.result.inspection?.fee).toBe(2000);
    await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    const rows = await f.owner.query(q('reports'), { sessionId: f.sessionId });
    expect(rows.find(r => r.kind === 'records')?.report).toMatchObject({ worstHistoricalDamageClass: null, hasTotalLossHistory: null, structuralCondition: null, trueMileage: null });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(998000);
  });
  test('kayıtlı geçmiş kesin kapsamda görünür; mekanik veya gizli şasi bilgisi sızmaz', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.patch(f.secretId, { recordedHistory: { worstDamageClass: 'total_loss', hasTotalLossHistory: true } }));
    await start(f, 'records'); await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    const report = (await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0].report!;
    expect(report).toMatchObject({ worstHistoricalDamageClass: 'total_loss', hasTotalLossHistory: true, structuralCondition: null, enginePercent: null, repairCost: null });
  });
  test('sahiplik, açık onay ve ücret eşleşmesi zorunlu', async () => {
    const f = await fixture(), args = { sessionId: f.sessionId, kind: 'comprehensive' as const, expectedRevision: 3, requestId: 'explicit_confirm', quotedFee: 10000, confirmed: true as const };
    await expect(f.other.mutation(m('start'), args)).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.other.query(q('reports'), { sessionId: f.sessionId })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.other.query(q('quote'), { sessionId: f.sessionId, kind: 'records' })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.other.mutation(m('resume'), { sessionId: f.sessionId, kind: 'records' })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.owner.mutation(m('start'), { ...args, confirmed: false } as unknown as typeof args)).rejects.toThrow();
    await expect(f.owner.mutation(m('start'), { ...args, quotedFee: 1 })).rejects.toThrow('BROKERAGE_FEE_CHANGED');
    await expect(f.owner.mutation(m('start'), { ...args, expectedRevision: 2 })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
  });
  test('satıcı ret politikası ücret kesmez ve hasar teşhisi değildir', async () => {
    const f = await fixture();
    await f.t.run(async ctx => { const version = (await ctx.db.get(f.contentVersionId))!;
      await ctx.db.patch(version._id, { content: { ...version.content!, inspectionPolicy: 'denied' } }); });
    expect(await f.owner.query(q('quote'), { sessionId: f.sessionId, kind: 'comprehensive' })).toMatchObject({ permitted: false, refusalNote: expect.stringContaining('kanıtı değildir') });
    await expect(start(f, 'comprehensive')).rejects.toThrow('BROKERAGE_INSPECTION_REFUSED');
    expect(await f.owner.query(q('reports'), { sessionId: f.sessionId })).toEqual([]);
  });
  test('başlangıçta ve bitişte bakiye kontrolü; yarışta ücret alınmadan iptal', async () => {
    const f = await fixture(); await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 9999 }));
    await expect(start(f, 'comprehensive')).rejects.toThrow('BROKERAGE_INSUFFICIENT_BALANCE');
    await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 10000 }));
    await start(f, 'comprehensive'); await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 100 }));
    await vi.advanceTimersByTimeAsync(15000); await f.t.finishInProgressScheduledFunctions();
    const row = (await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0];
    expect(row).toMatchObject({ status: 'cancelled', chargedFee: 0, report: null });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(100);
  });
  test('aynı isteğin iki cihazda eşzamanlı tekrarı tek kayıt/tek kesinti', async () => {
    const f = await fixture(), args = { sessionId: f.sessionId, kind: 'records' as const, expectedRevision: 3, requestId: 'two_device_request', quotedFee: 2000, confirmed: true as const };
    const [a, b] = await Promise.all([f.owner.mutation(m('start'), args), f.t.withIdentity({ subject: f.userId }).mutation(m('start'), args)]);
    expect(a.inspection?.id).toBe(b.inspection?.id);
    await expect(f.owner.mutation(m('start'), { ...args, kind: 'comprehensive' })).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    await vi.advanceTimersByTimeAsync(5000); await f.t.finishInProgressScheduledFunctions();
    await f.t.mutation(m('completeScheduled'), { inspectionId: a.inspection!.id, attempt: 1 });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(998000);
    expect(await f.owner.query(q('reports'), { sessionId: f.sessionId })).toHaveLength(1);
  });
  test('ekspertiz sırasında konuşma engellenir; farklı paket aynı anda başlayamaz', async () => {
    const f = await fixture(), pending = await start(f, 'comprehensive');
    await expect(f.owner.mutation(choice, { sessionId: f.sessionId, expectedRevision: pending.result.session.revision, requestId: 'while_pending', choiceId: 'fair' })).rejects.toThrow('BROKERAGE_INSPECTION_PENDING');
    await expect(start(f, 'records')).rejects.toThrow('BROKERAGE_INSPECTION_PENDING');
  });
  test('yetersiz kalan süre ve gecikmiş tamamlanma para/rapor yaratmaz', async () => {
    const f = await fixture();
    vi.setSystemTime(NOW + 586_000);
    await expect(start(f, 'comprehensive')).rejects.toThrow('BROKERAGE_INSUFFICIENT_TIME');
    vi.setSystemTime(NOW + 580_000); await start(f, 'comprehensive');
    vi.setSystemTime(NOW + 600_000);
    const expired = await f.owner.mutation(m('resume'), { sessionId: f.sessionId, kind: 'comprehensive' });
    expect(expired).toMatchObject({ session: { status: 'expired', inspectionStatus: 'idle' }, inspection: { status: 'cancelled', chargedFee: 0 } });
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
  });
  test('bozuk gerçeklikte işlem geri alınır; onarıldıktan sonra aynı istek tamamlanır', async () => {
    const f = await fixture(), s = await start(f, 'comprehensive');
    await f.t.run(ctx => ctx.db.patch(f.secretId, { hasTotalLossHistory: false }));
    vi.setSystemTime(NOW + 15000);
    await expect(f.owner.mutation(m('resume'), { sessionId: f.sessionId, kind: 'comprehensive' })).rejects.toThrow('BROKERAGE_INVALID_TRUTH');
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
    expect((await f.owner.query(q('reports'), { sessionId: f.sessionId }))[0]).toMatchObject({ status: 'pending', chargedFee: 0, report: null });
    await f.t.run(ctx => ctx.db.patch(f.secretId, { hasTotalLossHistory: true }));
    expect(await f.owner.mutation(m('start'), s.args)).toMatchObject({ inspection: { status: 'completed', chargedFee: 10000 } });
  });
  test('inceleme olayları konuşma geçmişini düşürmez', async () => {
    const f = await fixture(); const before = await f.owner.query(history, { sessionId: f.sessionId });
    await f.t.run(async ctx => { for (let i = 0; i < 20; i++) await ctx.db.insert('brokerageSessionEvents', {
      sessionId: f.sessionId, playerId: f.playerId, requestId: `inspection_receipt_${i}`, action: 'inspection_start', payloadFingerprint: String(i),
      fromRevision: 3 + i, toRevision: 4 + i, resultingStatus: 'negotiating', createdAt: NOW }); });
    expect(await f.owner.query(history, { sessionId: f.sessionId })).toEqual(before);
  });
  test('ücret alt/üst sınırları ve görünür/kayıtlı tutarlılık', async () => {
    expect([brokerageInspectionFee('records', 1), brokerageInspectionFee('records', 10_000_000)]).toEqual([1000, 5000]);
    expect([brokerageInspectionFee('comprehensive', 1), brokerageInspectionFee('comprehensive', 10_000_000)]).toEqual([5000, 25000]);
    const f = await fixture(), secret = (await f.t.run(ctx => ctx.db.get(f.secretId)))!, session = (await f.t.run(ctx => ctx.db.get(f.sessionId)))!;
    expect(() => validateBrokerageTruth({ ...secret, visibleDamagedParts: ['unknown'] }, session)).toThrow('BROKERAGE_INVALID_VISIBLE_DAMAGE');
    expect(() => validateBrokerageTruth({ ...secret, recordedHistory: { worstDamageClass: 'none', hasTotalLossHistory: true } }, session)).toThrow('BROKERAGE_INVALID_RECORDED_HISTORY');
    expect(() => validateBrokerageTruth({ ...secret, drivability: 'scrap' }, session)).toThrow('BROKERAGE_INVALID_DRIVABILITY');
  });
});
