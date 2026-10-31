import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import type * as skillsApi from './brokerageSkills';
import type * as negotiation from './brokerageNegotiation';
import schema from './schema';
import { modules } from './test.setup';
import { DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS, brokerageSearchDuration } from './lib/brokerage';
import { BROKERAGE_SKILL_KEYS, marketEstimate, skillEffect, type BrokerageSkillKey } from './lib/brokerageSkills';
import { brokeragePersonalityTemplate, conversationView } from './lib/brokerageNegotiation';

type Api = ApiFromModules<{ brokerageSkills: typeof skillsApi; brokerageNegotiation: typeof negotiation }>;
const current = makeFunctionReference<'query', {}, FunctionReturnType<Api['brokerageSkills']['current']>>('brokerageSkills:current');
const upgrade = makeFunctionReference<'mutation', FunctionArgs<Api['brokerageSkills']['upgrade']>, FunctionReturnType<Api['brokerageSkills']['upgrade']>>('brokerageSkills:upgrade');
const begin = makeFunctionReference<'mutation', FunctionArgs<Api['brokerageNegotiation']['beginConversation']>, FunctionReturnType<Api['brokerageNegotiation']['beginConversation']>>('brokerageNegotiation:beginConversation');
const NOW = Date.now();

async function fixture(balance = 10_000_000, enabled = true) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {}), otherUser = await ctx.db.insert('users', {});
    const base = { role: 'player' as const, displayName: 'Simsar', username: 'simsar', avatarInitials: 'SS', city: 'İstanbul', balance,
      xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0,
      successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW };
    const playerId = await ctx.db.insert('players', { ...base, userId });
    const otherPlayerId = await ctx.db.insert('players', { ...base, username: 'other', userId: otherUser });
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', { version: 1, status: 'published', publishedAt: NOW,
      settings: DEFAULT_BROKERAGE_SETTINGS, createdAt: NOW, createdBy: playerId });
    const controlId = await ctx.db.insert('brokerageSearchControl', { key: 'current', revision: 0, enabled, pauseNewSearches: false,
      settingsVersionId, candidateIds: [], updatedAt: NOW, updatedBy: playerId });
    return { userId, playerId, otherUser, otherPlayerId, settingsVersionId, controlId };
  });
  return { t, ...ids, owner: t.withIdentity({ subject: ids.userId }), other: t.withIdentity({ subject: ids.otherUser }) };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function quote(f: Fixture, skill: BrokerageSkillKey, requestId = `upgrade_${skill}`) {
  const view = await f.owner.query(current, {}), row = view.rows.find(r => r.skill === skill)!;
  return { skill, expectedLevel: row.level, expectedRevision: view.revision, settingsVersionId: view.settingsVersionId!, quotedCost: row.cost ?? 1,
    requestId, confirmed: true as const };
}

describe('Altı beceri eğitimi', () => {
  test.each(BROKERAGE_SKILL_KEYS)('%s tüm seviyeleri doğru bedelle sırayla yükselir; tavan ücretsiz korunur', async skill => {
    const f = await fixture();
    for (let level = 1; level < 10; level++) {
      const args = await quote(f, skill, `${skill}_level_${level}`);
      expect(args).toMatchObject({ expectedLevel: level, quotedCost: DEFAULT_BROKERAGE_SETTINGS.skillUpgradeCosts[level - 1] });
      const result = await f.owner.mutation(upgrade, args);
      expect(result.current.skills[skill]).toBe(level + 1);
      expect(result.upgrade).toMatchObject({ fromLevel: level, toLevel: level + 1, cost: args.quotedCost });
    }
    expect((await f.t.run(ctx => ctx.db.get(f.playerId)))?.balance).toBe(9_080_000);
    const max = await quote(f, skill, `${skill}_max`);
    await expect(f.owner.mutation(upgrade, max)).rejects.toThrow('BROKERAGE_MAX_SKILL_LEVEL');
    expect((await f.owner.query(current, {})).rows.find(r => r.skill === skill)).toMatchObject({ level: 10, cost: null, nextLevel: null });
    expect(await f.t.run(ctx => ctx.db.query('brokerageSkillUpgrades').withIndex('by_playerId_and_createdAt', x => x.eq('playerId', f.playerId)).take(60))).toHaveLength(9);
  });
  test('altı beceri toplam 5.520.000; ayrı para birimi/XP/bekleme yok', async () => {
    const f = await fixture();
    for (const skill of BROKERAGE_SKILL_KEYS) for (let level = 1; level < 10; level++)
      await f.owner.mutation(upgrade, await quote(f, skill, `${skill}_all_${level}`));
    expect(await f.t.run(ctx => ctx.db.get(f.playerId))).toMatchObject({ balance: 4_480_000, xp: 0 });
    expect((await f.owner.query(current, {})).revision).toBe(54);
  });
  test('başlangıçta durum kaydı gerekmez; anonim veya oyuncu ID taklidi kabul edilmez', async () => {
    const f = await fixture(), args = await quote(f, 'bargaining');
    expect((await f.owner.query(current, {})).rows).toHaveLength(6);
    await expect(f.t.query(current, {})).rejects.toThrow();
    await expect(f.t.mutation(upgrade, args)).rejects.toThrow();
    await expect(f.other.mutation(upgrade, { ...args, playerId: f.playerId } as typeof args)).rejects.toThrow();
    await f.other.mutation(upgrade, args);
    expect((await f.owner.query(current, {})).skills.bargaining).toBe(1);
    expect((await f.other.query(current, {})).skills.bargaining).toBe(2);
  });
  test('eski seviye, yanlış ücret ve açık onay eksikliği yazmaz', async () => {
    const f = await fixture(), args = await quote(f, 'bargaining');
    await expect(f.owner.mutation(upgrade, { ...args, expectedLevel: 3 })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    await expect(f.owner.mutation(upgrade, { ...args, quotedCost: 10001 })).rejects.toThrow('BROKERAGE_COST_CHANGED');
    await expect(f.owner.mutation(upgrade, { ...args, confirmed: false } as unknown as typeof args)).rejects.toThrow();
    await expect(f.owner.mutation(upgrade, { ...args, skill: 'magic' } as unknown as typeof args)).rejects.toThrow();
    expect((await f.owner.query(current, {})).revision).toBe(0);
  });
  test.each([0, -1, 1.5, 11, Infinity, NaN])('geçersiz seviye %s', async level => {
    const f = await fixture(), args = await quote(f, 'bargaining');
    await expect(f.owner.mutation(upgrade, { ...args, expectedLevel: level })).rejects.toThrow();
  });
  test('bakiye alt sınırı ve önceden düşülmüş bloke ikinci kez düşülmez', async () => {
    const f = await fixture(9999), args = await quote(f, 'connections');
    await expect(f.owner.mutation(upgrade, args)).rejects.toThrow('BROKERAGE_INSUFFICIENT_BALANCE');
    await f.t.run(ctx => ctx.db.patch(f.playerId, { balance: 10000, blockedBalance: 900000 }));
    expect((await f.owner.query(current, {})).balance).toBe(10000);
    const result = await f.owner.mutation(upgrade, args);
    expect(result.current.balance).toBe(0);
    expect(await f.t.run(ctx => ctx.db.get(f.playerId))).toMatchObject({ balance: 0, blockedBalance: 900000 });
  });
  test('aynı istek tekrarı tek kesinti; değiştirilmiş payload çatışır', async () => {
    const f = await fixture(), args = await quote(f, 'bargaining');
    const first = await f.owner.mutation(upgrade, args);
    expect(await f.owner.mutation(upgrade, args)).toMatchObject({ replayed: true, upgrade: first.upgrade });
    await expect(f.owner.mutation(upgrade, { ...args, skill: 'persuasion' })).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    expect((await f.owner.query(current, {})).balance).toBe(9_990_000);
  });
  test('iki cihazın farklı beceri harcaması tek revizyonla fazla harcayamaz', async () => {
    const f = await fixture(10000), args = await quote(f, 'bargaining'), otherDevice = f.t.withIdentity({ subject: f.userId });
    const results = await Promise.allSettled([f.owner.mutation(upgrade, args), otherDevice.mutation(upgrade, {
      ...args, skill: 'persuasion', requestId: 'other_device_upgrade' })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await f.owner.query(current, {})).balance).toBe(0);
    expect((await f.owner.query(current, {})).revision).toBe(1);
  });
  test('ayar sürümü değişince eski teklif reddedilir; kapalı özellik para almaz', async () => {
    const f = await fixture(), args = await quote(f, 'bargaining');
    await f.t.run(async ctx => {
      const next = await ctx.db.insert('brokerageSettingsVersions', { version: 2, status: 'published', publishedAt: NOW,
        settings: DEFAULT_BROKERAGE_SETTINGS, createdAt: NOW, createdBy: f.playerId });
      await ctx.db.patch(f.controlId, { settingsVersionId: next });
    });
    await expect(f.owner.mutation(upgrade, args)).rejects.toThrow('BROKERAGE_SETTINGS_CHANGED');
    await f.t.run(ctx => ctx.db.patch(f.controlId, { enabled: false }));
    expect(await f.owner.query(current, {})).toMatchObject({ enabled: false, settingsVersionId: null });
    await expect(f.owner.mutation(upgrade, args)).rejects.toThrow('BROKERAGE_DISABLED');
  });
  test('devam eden arama ve görüşme snapshotları eğitimle değişmez', async () => {
    const f = await fixture();
    const sessionId = await f.t.run(async ctx => {
      const content = brokeragePersonalityTemplate('experienced');
      const contentVersionId = await ctx.db.insert('brokerageContentVersions', { key: 'murat', version: 1, status: 'published', publishedAt: NOW,
        content, npcName: content.npcName, locationName: content.locationName, createdAt: NOW, createdBy: f.playerId });
      const id = await ctx.db.insert('brokerageSessions', { playerId: f.playerId, status: 'found', revision: 1, foundAt: NOW, settingsVersionId: f.settingsVersionId,
        contentVersionId, settingsSnapshot: DEFAULT_BROKERAGE_SETTINGS, pool: 'normal', searchConnectionsLevel: 1, createdAt: NOW, updatedAt: NOW,
        searchReadyAt: NOW, opportunityExpiresAt: NOW + 3600000, turn: 0, offerEnabled: false, inspectionStatus: 'idle', sellerName: 'Murat', locationName: 'Sanayi',
        claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148000, fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760000 } });
      await ctx.db.insert('brokerageSessionSecrets', { sessionId: id, playerId: f.playerId, floorPrice: 610000, referenceValue: 680000, honesty: 30, patience: 100,
        trueMileage: 248000, currentDamageClass: 'none', worstHistoricalDamageClass: 'none', hasTotalLossHistory: false, structuralCondition: 'intact', airbagCondition: 'intact',
        enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, paintedParts: [], replacedParts: [], damagedParts: [], repairCost: 0, fixedAt: NOW });
      await ctx.db.insert('brokeragePlayers', { playerId: f.playerId, skills: INITIAL_BROKERAGE_SKILLS, revision: 0, activeSessionId: id, cooldownUntil: 0, updatedAt: NOW });
      return id;
    });
    const before = await f.owner.mutation(begin, { sessionId, expectedRevision: 1, requestId: 'snapshot_begin' });
    for (const skill of BROKERAGE_SKILL_KEYS) await f.owner.mutation(upgrade, await quote(f, skill, `snapshot_${skill}`));
    const session = (await f.t.run(ctx => ctx.db.get(sessionId)))!;
    expect(session.conversationSkills).toEqual(INITIAL_BROKERAGE_SKILLS);
    expect(session.searchConnectionsLevel).toBe(1); expect(session.searchReadyAt).toBe(NOW);
    expect(session.marketEstimate).toEqual(before.session.marketEstimate);
    expect((await f.owner.query(current, {})).skills.marketKnowledge).toBe(2);
    const nextSession = await f.t.run(async ctx => {
      const { _id, _creationTime, conversationSkills, conversationStartedAt, conversationExpiresAt, dialogueNodeId, conversation, marketEstimate, ...rest } = session;
      const id = await ctx.db.insert('brokerageSessions', { ...rest, status: 'found', revision: 1 });
      const oldSecret = (await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', x => x.eq('sessionId', sessionId)).unique())!;
      const { _id: oldId, _creationTime: oldTime, negotiation, ...truth } = oldSecret;
      await ctx.db.insert('brokerageSessionSecrets', { ...truth, sessionId: id });
      const state = (await ctx.db.query('brokeragePlayers').withIndex('by_playerId', x => x.eq('playerId', f.playerId)).unique())!;
      await ctx.db.patch(state._id, { activeSessionId: id }); return id;
    });
    await f.owner.mutation(begin, { sessionId: nextSession, expectedRevision: 1, requestId: 'next_snapshot_begin' });
    expect((await f.t.run(ctx => ctx.db.get(nextSession)))?.conversationSkills?.marketKnowledge).toBe(2);
  });
  test('tüm seviyelerde etkiler sınırda; piyasa tahmini sabit ve gizli değer gerektirmez', () => {
    for (let level = 1; level <= 10; level++) {
      for (const skill of BROKERAGE_SKILL_KEYS) expect(skillEffect(skill, level)).not.toBe('');
      expect(brokerageSearchDuration(60000, level, 'normal', DEFAULT_BROKERAGE_SETTINGS)).toBe(Math.round(60000 * (1 - .03 * (level - 1))));
      expect(brokerageSearchDuration(60000, level, 'special', DEFAULT_BROKERAGE_SETTINGS)).toBe(60000);
      const estimate = marketEstimate('same-session', 760000, level);
      expect(estimate).toEqual(marketEstimate('same-session', 760000, level));
      expect(estimate.uncertaintyPercent).toBe(25 - (level - 1) * 15 / 9);
      if (level > 1) expect(estimate.upper - estimate.lower).toBeLessThan(marketEstimate('same-session', 760000, level - 1).upper - marketEstimate('same-session', 760000, level - 1).lower);
    }
    const content = brokeragePersonalityTemplate('experienced'), details = content.nodes.find(n => n.id === 'details')!;
    for (const [level, text] of [[3, 'Boya'], [6, 'Motor'], [9, 'Şasi']] as const) {
      const view = conversationView(details, { ...INITIAL_BROKERAGE_SKILLS, vehicleKnowledge: level }, [], 'neutral', null, 'experienced');
      expect(view.choices.find(c => c.id === 'technical')?.text).toContain(text);
    }
  });
});
