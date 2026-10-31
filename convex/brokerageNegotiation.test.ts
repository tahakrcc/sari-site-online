import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type * as negotiation from './brokerageNegotiation';
import schema from './schema';
import { modules } from './test.setup';
import { attachBrokerageSession, commitBrokerageTransition, DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS } from './lib/brokerage';
import { brokeragePersonalityTemplate, PERSONALITY_APPROACH, PERSONALITY_VISUAL_KEY, requiredOffer, advanceDialogueNegotiation, repetitionResponse, dialogueAcknowledgement,
  sellerOfferSpeech, naturalSellerSpeech } from './lib/brokerageNegotiation';
import { DEFAULT_BROKERAGE_CONTENT, validateBrokerageContent } from './lib/brokerageContent';

type Api = ApiFromModules<{ brokerageNegotiation: typeof negotiation }>['brokerageNegotiation'];
function mutation<K extends 'beginConversation' | 'selectChoice' | 'offer'>(name: K) {
  return makeFunctionReference<'mutation', FunctionArgs<Api[K]>, FunctionReturnType<Api[K]>>(`brokerageNegotiation:${name}`);
}
const history = makeFunctionReference<'query', FunctionArgs<Api['history']>, FunctionReturnType<Api['history']>>('brokerageNegotiation:history');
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
    return { userId, otherUserId, playerId, sessionId, secretId, contentVersionId };
  });
  return { t, ...ids, owner: t.withIdentity({ subject: ids.userId }), other: t.withIdentity({ subject: ids.otherUserId }) };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const beginArgs = (f: Fixture) => ({ sessionId: f.sessionId, expectedRevision: 1, requestId: 'begin_first' });
async function begin(f: Fixture) { return f.owner.mutation(mutation('beginConversation'), beginArgs(f)); }
async function price(f: Fixture) {
  const b = await begin(f);
  return f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: b.session.revision, requestId: 'choice_direct', choiceId: 'direct' });
}

describe('Kişilikli pazarlık', () => {
  test('farklı konu aynı konuşma tarzıyla tekrar cezası almaz; aynı konu kademeli tepki alır', () => {
    const initial = { trust: 50, patience: 100, concession: 0, tactics: [] as string[] };
    const args = { sessionId: 'test', turn: 0, persuasion: 1, personality: 'experienced' as const, approach: 'listen', verifiedEvidence: false, topic: 'history' };
    const first = advanceDialogueNegotiation(initial, args);
    const other = advanceDialogueNegotiation(first, { ...args, topic: 'reason-for-sale' });
    expect(other.patience).toBe(90);
    const second = advanceDialogueNegotiation(first, args);
    const third = advanceDialogueNegotiation(second, args);
    expect(second.patience).toBe(87); expect(third.patience).toBe(67);
    expect(repetitionResponse('experienced', 1).expression).toBe('skeptical');
    expect(repetitionResponse('experienced', 2).expression).toBe('angry');
    expect(repetitionResponse('hurried', 2).loss).toBeGreaterThan(repetitionResponse('talkative', 2).loss);
  });
  test('yeni doğrulanmış kanıt aynı konu olsa da tekrar değildir', () => {
    const first = { trust: 50, patience: 100, concession: 0, tactics: ['evidence', 'topic:report'] };
    const result = advanceDialogueNegotiation(first, { sessionId: 'test', turn: 2, persuasion: 1, personality: 'experienced', approach: 'evidence', verifiedEvidence: true, topic: 'report' });
    expect(result.patience).toBe(95); expect(result.tactics).toContain('verified_report');
  });
  test('metin seçimi yeniden bağlantıda sabit, kişiliğe göre farklıdır', () => {
    expect(dialogueAcknowledgement('hurried', 's1', 2, 'listen')).toBe(dialogueAcknowledgement('hurried', 's1', 2, 'listen'));
    expect(dialogueAcknowledgement('hurried', 's1', 2, 'listen')).not.toBe(dialogueAcknowledgement('attached', 's1', 2, 'listen'));
    expect(new Set(Array.from({length:6},(_,i)=>dialogueAcknowledgement('experienced', 's1', i, 'listen'))).size).toBe(2);
  });
  test('satıcı seçilen konuyu yanıtlar ve teklifinde somut karşı rakam verir', () => {
    expect(dialogueAcknowledgement('experienced', 's1', 2, 'evidence')).toMatch(/Kayıt|Kontrol/);
    expect(dialogueAcknowledgement('experienced', 's1', 2, 'listen')).toMatch(/kullan|Bakım/);
    expect(sellerOfferSpeech('experienced', 620_000, 700_000, false, false)).toContain('700.000');
    expect(sellerOfferSpeech('experienced', 700_000, null, true, false)).toContain('700.000');
    expect(sellerOfferSpeech('experienced', 700_000, null, true, false)).toMatch(/satın almayı/i);
  });
  test('eski hazır konuşma araç beyanına dayanır, bilinmeyen bakım geçmişi uydurmaz', () => {
    const speech = naturalSellerSpeech('Anlattıklarımı kayıtlarla kontrol edebilirsiniz. Söylediklerim ekspertiz yerine geçmez.', { mileage: 148_000 });
    expect(speech).toContain('148.000');
    expect(speech).toContain('birlikte kontrol edelim');
    expect(speech).not.toMatch(/düzenli bakım|hasarsız/);
  });
  test('düşük teklif tekrarı önce hatırlatma sonra öfke; yeniden deneme sabrı tekrar azaltmaz', async () => {
    const f=await fixture(); let p=await price(f);
    for(let i=0;i<3;i++){
      const args={sessionId:f.sessionId,expectedRevision:p.session.revision,requestId:`repeat_stage_${i}`,amount:1};
      p=await f.owner.mutation(mutation('offer'),args);
      expect(p.session.conversation?.expression).toBe(i<2?'skeptical':'angry');
      const before=(await f.t.run(ctx=>ctx.db.get(f.secretId)))!.negotiation;
      await f.owner.mutation(mutation('offer'),args);
      expect((await f.t.run(ctx=>ctx.db.get(f.secretId)))!.negotiation).toEqual(before);
    }
    expect(p.session.speech).toContain('rahatsız');
  });
  test.each(Object.keys(PERSONALITY_VISUAL_KEY) as (keyof typeof PERSONALITY_VISUAL_KEY)[])('canonical %s visual ignores display-name changes', async personality => {
    const f = await fixture(personality);
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { sellerName: 'Tamamen başka görünen ad' }));
    expect((await begin(f)).session.seller?.visualKey).toBe(PERSONALITY_VISUAL_KEY[personality]);
  });
  test('düşük teklif güveni azaltınca önceki karşı teklif yine kabul edilir', async () => {
    const f = await fixture(), p = await price(f);
    await f.t.run(async ctx => {
      const secret = (await ctx.db.get(f.secretId))!;
      await ctx.db.patch(secret._id, { negotiation: { ...secret.negotiation!, trust: 90 } });
    });
    const counter = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'low_trust_offer', amount: 1 });
    const quote = counter.session.conversation!.counterPrice!;
    const secret = (await f.t.run(ctx => ctx.db.get(f.secretId)))!;
    expect(secret.negotiation?.trust).toBe(85);
    expect(requiredOffer(760_000, 610_000, 1, secret.negotiation!.concession, 85, 'experienced')).toBeGreaterThan(quote);
    const accepted = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: counter.session.revision, requestId: 'firm_quote_accept', amount: quote });
    expect(accepted.session).toMatchObject({ status: 'agreed', acceptedPrice: quote });
  });
  test('sekiz turluk geçmiş anlaşma ve süre bitişinden sonra açılışı kaybetmez', async () => {
    const f = await fixture(); let p = await price(f);
    for (let index = 0; index < 7; index++) p = await f.owner.mutation(mutation('offer'), {
      sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: `full_history_${index}`,
      amount: index === 6 ? 760_000 : 620_000 + index * 1000 });
    expect(p.session).toMatchObject({ status: 'agreed', turn: 8 });
    await vi.advanceTimersByTimeAsync(600_000); await f.t.finishInProgressScheduledFunctions();
    expect((await f.t.run(ctx => ctx.db.get(f.sessionId)))?.status).toBe('expired');
    const rows = await f.owner.query(history, { sessionId: f.sessionId });
    expect(rows).toHaveLength(9); expect(rows[0].playerText).toBeNull();
    expect(rows[0].sellerText).toBe(brokeragePersonalityTemplate('experienced').nodes[0].speech);
    expect(rows[8].amount).toBe(760_000);
  });
  test.each(Object.keys(PERSONALITY_APPROACH) as (keyof typeof PERSONALITY_APPROACH)[])('%s: uzun bilgi yolu ve karşı tekliften anlaşma', async personality => {
    const f = await fixture(personality); let p = await begin(f);
    for (const choiceId of ['listen', 'open', 'fair']) p = await f.owner.mutation(mutation('selectChoice'), {
      sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: `path_${choiceId}`, choiceId });
    p = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'first_offer', amount: 620_000 });
    expect(p.session.status).toBe('negotiating');
    expect(p.session.conversation?.counterPrice).toBeGreaterThan(620_000);
    p = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'counter_accept', amount: p.session.conversation!.counterPrice! });
    expect(p.session.status).toBe('agreed'); expect(p.session.turn).toBe(5);
  });
  test('sekizinci turdaki geçerli teklif kabul, reddedilen teklif kapanış üretir', async () => {
    for (const amount of [760_000, 650_000]) {
      const f = await fixture(), p = await price(f);
      await f.t.run(ctx => ctx.db.patch(f.sessionId, { turn: 7 }));
      const result = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'last_turn_offer', amount });
      expect(result.session.turn).toBe(8); expect(result.session.status).toBe(amount === 760_000 ? 'agreed' : 'seller_left');
    }
  });
  test.each(Object.keys(PERSONALITY_APPROACH) as (keyof typeof PERSONALITY_APPROACH)[])('%s: geçerli üç seçenek, fiyat açılır ve ödeme olmadan anlaşılır', async personality => {
    expect(validateBrokerageContent(brokeragePersonalityTemplate(personality))).toEqual([]);
    const f = await fixture(personality), p = await price(f);
    expect(p.session.conversation?.choices).toHaveLength(3);
    expect(p.session.offerEnabled).toBe(true);
    const a = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'offer_asking', amount: 760_000 });
    expect(a.session).toMatchObject({ status: 'agreed', acceptedPrice: 760_000, turn: 2, offerEnabled: false });
    expect(a.session.conversation?.choices).toEqual([]);
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(1_000_000);
    expect(await f.t.run(ctx => ctx.db.query('vehicles').take(1))).toHaveLength(0);
    expect(JSON.stringify(a)).not.toMatch(/floorPrice|referenceValue|trueMileage|honesty|patience|610000|248000/);
  });
  test('başlatma tekrarı süreyi ve yetenek snapshotını değiştirmez', async () => {
    const f = await fixture(), b = await begin(f);
    await f.t.run(async ctx => {
      const state = (await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.playerId)).unique())!;
      await ctx.db.patch(state._id, { skills: { ...INITIAL_BROKERAGE_SKILLS, bargaining: 10 } });
    });
    vi.setSystemTime(NOW + 90_000);
    const retry = await begin(f);
    expect(retry).toMatchObject({ replayed: true, session: { conversationExpiresAt: b.session.conversationExpiresAt, revision: 2 } });
    expect((await f.t.run(ctx => ctx.db.get(f.sessionId)))?.conversationSkills?.bargaining).toBe(1);
  });
  test('üç uç nokta ve geçmiş sahiplik/kimlik kontrolü yapar', async () => {
    const f = await fixture();
    await expect(f.other.mutation(mutation('beginConversation'), beginArgs(f))).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.t.mutation(mutation('beginConversation'), beginArgs(f))).rejects.toThrow();
    await price(f);
    await expect(f.other.mutation(mutation('selectChoice'), { ...beginArgs(f), choiceId: 'fair' })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.other.mutation(mutation('offer'), { ...beginArgs(f), amount: 760_000 })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    await expect(f.other.query(history, { sessionId: f.sessionId })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
  });
  test.each([0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('geçersiz teklif %s tur tüketmez', async amount => {
    const f = await fixture(), p = await price(f);
    await expect(f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'invalid_offer', amount })).rejects.toThrow();
    expect((await f.t.run(ctx => ctx.db.get(f.sessionId)))?.turn).toBe(1);
  });
  test('teklif kilidi, bakiye, istenen fiyat üst sınırı', async () => {
    const f = await fixture(), b = await begin(f);
    await expect(f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: b.session.revision, requestId: 'offer_locked', amount: 700_000 })).rejects.toThrow('BROKERAGE_OFFERS_LOCKED');
    const p = await f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 2, requestId: 'direct_choice', choiceId: 'direct' });
    await expect(f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'over_asking', amount: 760_001 })).rejects.toThrow('BROKERAGE_ABOVE_ASKING');
    await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 699_999 }));
    await expect(f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'over_balance', amount: 700_000 })).rejects.toThrow('BROKERAGE_INSUFFICIENT_BALANCE');
  });
  test('aynı istek tek tur; değiştirilmiş payload ve eski tur reddedilir', async () => {
    const f = await fixture(), p = await price(f);
    const args = { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'offer_retry', amount: 650_000 };
    const first = await f.owner.mutation(mutation('offer'), args);
    expect(await f.owner.mutation(mutation('offer'), args)).toMatchObject({ replayed: true, session: { revision: first.session.revision, turn: 2 } });
    await expect(f.owner.mutation(mutation('offer'), { ...args, amount: 660_000 })).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    await expect(f.owner.mutation(mutation('offer'), { ...args, requestId: 'stale_offer' })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    await expect(f.owner.mutation(mutation('selectChoice'), { ...args, amount: undefined, choiceId: 'fair' } as unknown as FunctionArgs<Api['selectChoice']>)).rejects.toThrow();
    const rows = await f.owner.query(history, { sessionId: f.sessionId });
    expect(rows.filter(row => row.amount === 650_000)).toHaveLength(1);
  });
  test('iki cihaz aynı revizyonu kullanınca yalnız bir tur işlenir', async () => {
    const f = await fixture(), p = await price(f), second = f.t.withIdentity({ subject: f.userId });
    const args = { sessionId: f.sessionId, expectedRevision: p.session.revision, amount: 650_000 };
    const results = await Promise.allSettled([
      f.owner.mutation(mutation('offer'), { ...args, requestId: 'device_one' }),
      second.mutation(mutation('offer'), { ...args, requestId: 'device_two' }),
    ]);
    expect(results.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(row => row.status === 'rejected')).toHaveLength(1);
    expect((await f.t.run(ctx => ctx.db.get(f.sessionId)))?.turn).toBe(2);
  });
  test('yayınlanan yeni sürüm ve arşivleme aktif konuşmanın içeriğini değiştirmez', async () => {
    const f = await fixture(), p = await price(f);
    await f.t.run(async ctx => {
      const old = (await ctx.db.get(f.contentVersionId))!;
      await ctx.db.patch(old._id, { status: 'archived' });
      await ctx.db.insert('brokerageContentVersions', { key: old.key, version: 2, status: 'published', publishedAt: NOW,
        npcName: 'Yeni kişi', locationName: 'Yeni mekân', content: brokeragePersonalityTemplate('hurried'), createdAt: NOW, createdBy: f.playerId });
    });
    const result = await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'old_version_offer', amount: 760_000 });
    expect(result.session.seller?.name).toBe('Murat'); expect(result.session.status).toBe('agreed');
  });
  test('süre sınırındaki teklif anlaşma yaratmaz, geciken scheduler durumu uzatmaz', async () => {
    const f = await fixture(), p = await price(f);
    vi.setSystemTime(p.session.conversationExpiresAt!);
    expect(await f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'expired_offer', amount: 760_000 })).toMatchObject({ session: { status: 'expired', acceptedPrice: null } });
  });
  test('zamanlanmış görüşme süresi, fırsat bitmeden kapanır', async () => {
    const f = await fixture(); await begin(f);
    await vi.advanceTimersByTimeAsync(600_000); await f.t.finishInProgressScheduledFunctions();
    expect((await f.t.run(ctx => ctx.db.get(f.sessionId)))?.status).toBe('expired');
  });
  test('beceri ve doğrulanmış bilgi koşulları sunucuda korunur', async () => {
    const f = await fixture(); await begin(f);
    await f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 2, requestId: 'listen_first', choiceId: 'listen' });
    await expect(f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 3, requestId: 'technical_locked', choiceId: 'technical' })).rejects.toThrow('BROKERAGE_SKILL_REQUIRED');
    await f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 3, requestId: 'open_second', choiceId: 'open' });
    await expect(f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 4, requestId: 'fact_locked', choiceId: 'explain' })).rejects.toThrow('BROKERAGE_FACT_REQUIRED');
  });
  test('tekrar düşük teklif sabrı tüketir; gizli tabanın altında anlaşma yok', async () => {
    const f = await fixture(); let p = await price(f);
    for (let n = 0; n < 5 && p.session.status === 'negotiating'; n++) p = await f.owner.mutation(mutation('offer'), {
      sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: `low_offer_${n}`, amount: 1 });
    expect(p.session.status).toBe('seller_left'); expect(p.session.acceptedPrice).toBeNull();
    const secret = (await f.t.run(ctx => ctx.db.get(f.secretId)))!;
    expect(secret.negotiation?.patience).toBe(0); expect(secret.negotiation!.trust).toBeGreaterThanOrEqual(0);
    const state = await f.t.run(ctx => ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.playerId)).unique());
    expect(state?.activeSessionId).toBeUndefined(); expect(state?.cooldownUntil).toBe(NOW + 120_000);
  });
  test('eski içerik agreement düğümü fiyat olmadan anlaşma yaratamaz; sekiz tur sınırı', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.patch(f.contentVersionId, { content: DEFAULT_BROKERAGE_CONTENT }));
    await begin(f);
    let p = await f.owner.mutation(mutation('selectChoice'), { sessionId: f.sessionId, expectedRevision: 2, requestId: 'history_first', choiceId: 'history' });
    for (let n = 0; n < 7 && p.session.status === 'negotiating'; n++) p = await f.owner.mutation(mutation('selectChoice'), {
      sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: `repeat_choice_${n}`, choiceId: 'offer' });
    expect(p.session.status).toBe('seller_left'); expect(p.session.turn).toBeLessThanOrEqual(8); expect(p.session.acceptedPrice).toBeNull();
    expect((await f.t.run(ctx => ctx.db.get(f.secretId)))!.negotiation!.concession).toBeLessThanOrEqual(3);
  });
  test('tam taban ve bütün beceri/kişilik sınırları korunur', () => {
    for (const personality of Object.keys(PERSONALITY_APPROACH) as (keyof typeof PERSONALITY_APPROACH)[]) for (let skill = 1; skill <= 10; skill++) {
      const threshold = requiredOffer(760_000, 610_000, skill, 30, 100, personality);
      expect(Number.isSafeInteger(threshold)).toBe(true); expect(threshold).toBeGreaterThanOrEqual(610_000); expect(threshold).toBeLessThanOrEqual(760_000);
      expect(requiredOffer(100, 100, skill, 30, 100, personality)).toBe(100);
    }
  });
  test('inceleme sürerken konuşma/teklif turu tüketilmez', async () => {
    const f = await fixture(), p = await price(f);
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { inspectionStatus: 'pending' }));
    await expect(f.owner.mutation(mutation('offer'), { sessionId: f.sessionId, expectedRevision: p.session.revision, requestId: 'pending_offer', amount: 760_000 })).rejects.toThrow('BROKERAGE_INSPECTION_PENDING');
  });
});
