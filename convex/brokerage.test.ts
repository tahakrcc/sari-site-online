import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import type { Doc, Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';
import {
  assertBrokerageTurn, assertBrokerageVersionEditable, attachBrokerageSession,
  brokerageSearchDuration, commitBrokerageTransition, DEFAULT_BROKERAGE_SETTINGS,
  INITIAL_BROKERAGE_SKILLS, nextBrokerageState, validateBrokerageSettings, validateBrokerageSkills,
} from './lib/brokerage';
import type { BrokerageCommand } from './lib/brokerage';

const readSession = makeFunctionReference<'query', { sessionId: Id<'brokerageSessions'> }, unknown>('brokerage:session');
const NOW = 1_000_000;

async function fixture(attach = true) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    const playerId = await ctx.db.insert('players', {
      userId, role: 'player', displayName: 'Simsar', username: 'simsar',
      avatarInitials: 'SS', city: 'İstanbul', balance: 1_000_000,
      xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0,
      purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0,
      totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
      profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: NOW,
    });
    const settingsVersionId = await ctx.db.insert('brokerageSettingsVersions', {
      version: 1, status: 'published', settings: DEFAULT_BROKERAGE_SETTINGS,
      createdAt: NOW, createdBy: playerId, publishedAt: NOW,
    });
    const contentVersionId = await ctx.db.insert('brokerageContentVersions', {
      key: 'murat', version: 1, status: 'published', npcName: 'Murat', locationName: 'Sanayi',
      createdAt: NOW, createdBy: playerId, publishedAt: NOW,
    });
    const sessionId = await ctx.db.insert('brokerageSessions', {
      playerId, status: 'searching', revision: 0, settingsVersionId, contentVersionId,
      settingsSnapshot: DEFAULT_BROKERAGE_SETTINGS, pool: 'normal', searchConnectionsLevel: 1,
      createdAt: NOW, updatedAt: NOW, searchReadyAt: NOW + 60_000,
      opportunityExpiresAt: NOW + 60_000 + DEFAULT_BROKERAGE_SETTINGS.opportunityMs,
      turn: 0, offerEnabled: false, inspectionStatus: 'idle', sellerName: 'Murat', locationName: 'Sanayi',
      claim: { brand: 'Pejo', model: '301', year: 2017, mileage: 148_000, fuel: 'Dizel', transmission: 'Manuel', askingPrice: 760_000 },
    });
    const secretId = await ctx.db.insert('brokerageSessionSecrets', {
      sessionId, playerId, floorPrice: 610_000, referenceValue: 680_000, honesty: 30, patience: 70,
      trueMileage: 248_000, currentDamageClass: 'none', worstHistoricalDamageClass: 'total_loss',
      hasTotalLossHistory: true, structuralCondition: 'repaired', airbagCondition: 'replaced',
      enginePercent: 80, transmissionPercent: 90, bodyPercent: 95, paintedParts: [],
      replacedParts: ['hood'], damagedParts: [], repairCost: 0, fixedAt: NOW,
    });
    if (attach) await attachBrokerageSession(ctx, sessionId, NOW);
    return { userId, playerId, settingsVersionId, contentVersionId, sessionId, secretId };
  });
  return { t, ...ids, owner: t.withIdentity({ subject: ids.userId }) };
}

async function stored(f: Awaited<ReturnType<typeof fixture>>) {
  return (await f.t.run(ctx => ctx.db.get(f.sessionId)))!;
}

async function move(f: Awaited<ReturnType<typeof fixture>>, command: BrokerageCommand, expectedRevision: number, now: number, requestId = `request_${expectedRevision}`) {
  return f.t.run(ctx => commitBrokerageTransition(ctx, { sessionId: f.sessionId, command, expectedRevision, now, requestId }));
}

describe('Simsarlık temel doğrulama', () => {
  test('altı beceri ve normal/özel arama süreleri', () => {
    expect(Object.keys(INITIAL_BROKERAGE_SKILLS)).toHaveLength(6);
    expect(brokerageSearchDuration(60_000, 10, 'normal', DEFAULT_BROKERAGE_SETTINGS)).toBe(43_800);
    expect(brokerageSearchDuration(60_000, 10, 'special', DEFAULT_BROKERAGE_SETTINGS)).toBe(60_000);
    expect(brokerageSearchDuration(30_000, 1, 'normal', DEFAULT_BROKERAGE_SETTINGS)).toBe(30_000);
  });
  test.each([0, 11, 1.5, NaN, Infinity])('geçersiz seviye %s', value => {
    expect(() => validateBrokerageSkills({ ...INITIAL_BROKERAGE_SKILLS, connections: value })).toThrow();
  });
  test('ayar aralıkları, tam sayılar, maliyet tablosu doğrulanır', () => {
    expect(() => validateBrokerageSettings(DEFAULT_BROKERAGE_SETTINGS)).not.toThrow();
    for (const patch of [{ searchMinMs: 100_000 }, { conversationMs: Infinity }, { maxTurns: 9 }, { cooldownMs: -1 }, { connectionsReductionPerLevel: .04 }, { skillUpgradeCosts: [1] }]) {
      expect(() => validateBrokerageSettings({ ...DEFAULT_BROKERAGE_SETTINGS, ...patch })).toThrow();
    }
  });
});

describe('Simsarlık gizlilik ve yetki', () => {
  test('anonim istek ve başka oyuncu engellenir; bulunmadan önce araç sızmaz', async () => {
    const f = await fixture();
    await expect(f.t.query(readSession, { sessionId: f.sessionId })).rejects.toThrow();
    const otherUser = await f.t.run(async ctx => {
      const id = await ctx.db.insert('users', {});
      const player = (await ctx.db.get(f.playerId))!;
      const { _id, _creationTime, ...data } = player;
      await ctx.db.insert('players', { ...data, userId: id, username: 'other' });
      return id;
    });
    await expect(f.t.withIdentity({ subject: otherUser }).query(readSession, { sessionId: f.sessionId })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
    const view = await f.owner.query(readSession, { sessionId: f.sessionId });
    expect(view).toMatchObject({ seller: null, claim: null, acceptedPrice: null });
    expect(JSON.stringify(view)).not.toMatch(/floorPrice|trueMileage|honesty|patience|hasTotalLossHistory|settingsVersionId|contentVersionId/);
  });
  test('bulundu yanıtı yalnızca beyanı gösterir, gerçek kilometre/pert sızmaz', async () => {
    const f = await fixture();
    await move(f, { kind: 'found' }, 0, NOW + 60_000);
    const view = await f.owner.query(readSession, { sessionId: f.sessionId });
    expect(view).toMatchObject({ seller: { name: 'Murat' }, claim: { mileage: 148_000 } });
    expect(JSON.stringify(view)).not.toMatch(/248000|610000|total_loss/);
  });
  test.each(['deletion_pending', 'deleted'] as const)('hesap yaşam döngüsü %s engellenir', async accountStatus => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.patch(f.playerId, { accountStatus }));
    await expect(f.owner.query(readSession, { sessionId: f.sessionId })).rejects.toThrow('ACCOUNT_CLOSED');
  });
  test('kalıcı yasaklı hesap engellenir', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.patch(f.playerId, { banPermanent: true }));
    await expect(f.owner.query(readSession, { sessionId: f.sessionId })).rejects.toThrow('askıya');
  });
  test('silinmiş oturum aynı erişim hatasını döndürür', async () => {
    const f = await fixture();
    await f.t.run(ctx => ctx.db.delete(f.sessionId));
    await expect(f.owner.query(readSession, { sessionId: f.sessionId })).rejects.toThrow('BROKERAGE_SESSION_UNAVAILABLE');
  });
});

describe('Simsarlık durum, süre ve tekrar güvenliği', () => {
  test('erken sonuç ve eski revizyon reddedilir', async () => {
    const f = await fixture();
    await expect(move(f, { kind: 'found' }, 0, NOW + 59_999)).rejects.toThrow('BROKERAGE_SEARCH_NOT_READY');
    await move(f, { kind: 'found' }, 0, NOW + 60_000);
    await expect(move(f, { kind: 'cancel' }, 0, NOW + 60_001, 'new_request')).rejects.toThrow('BROKERAGE_STALE_REVISION');
    expect((await stored(f)).revision).toBe(1);
  });
  test('aynı istek sonuç tekrarını döndürür; farklı yük aynı anahtarla çalışmaz', async () => {
    const f = await fixture();
    await move(f, { kind: 'found' }, 0, NOW + 60_000);
    expect(await move(f, { kind: 'found' }, 0, NOW + 60_001)).toMatchObject({ revision: 1, replayed: true });
    await expect(move(f, { kind: 'cancel' }, 0, NOW + 60_001)).rejects.toThrow('BROKERAGE_REQUEST_CONFLICT');
    const receipts = await f.t.run(ctx => ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_toRevision', q => q.eq('sessionId', f.sessionId)).take(10));
    expect(receipts).toHaveLength(1);
  });
  test('görüşme güncel becerileri sabitler; arama seviyesi ayrı kalır', async () => {
    const f = await fixture();
    await move(f, { kind: 'found' }, 0, NOW + 60_000);
    const upgraded = { ...INITIAL_BROKERAGE_SKILLS, persuasion: 3, connections: 2 };
    await f.t.run(async ctx => {
      const state = (await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.playerId)).unique())!;
      await ctx.db.patch(state._id, { skills: upgraded });
    });
    await expect(move(f, { kind: 'begin', skills: INITIAL_BROKERAGE_SKILLS }, 1, NOW + 60_001)).rejects.toThrow('BROKERAGE_SKILL_SNAPSHOT_MISMATCH');
    await move(f, { kind: 'begin', skills: upgraded }, 1, NOW + 60_001);
    expect(await stored(f)).toMatchObject({ searchConnectionsLevel: 1, conversationSkills: upgraded, conversationExpiresAt: NOW + 660_001 });
  });
  test('son saniye görüşmesi fırsat sonunu aşmaz ve tam sınırda kapanır', async () => {
    const f = await fixture();
    const deadline = (await stored(f)).opportunityExpiresAt;
    await move(f, { kind: 'found' }, 0, NOW + 60_000);
    await move(f, { kind: 'begin', skills: INITIAL_BROKERAGE_SKILLS }, 1, deadline - 1);
    expect((await stored(f)).conversationExpiresAt).toBe(deadline);
    await expect(move(f, { kind: 'cancel' }, 2, deadline)).rejects.toThrow('BROKERAGE_EXPIRED');
    await move(f, { kind: 'expire' }, 2, deadline);
    await expect(move(f, { kind: 'found' }, 3, deadline + 1)).rejects.toThrow('BROKERAGE_TERMINAL');
  });
  test('iptal pointerı temizler ve tek bekleme başlatır; erken veri açmaz', async () => {
    const f = await fixture();
    await move(f, { kind: 'cancel' }, 0, NOW + 1);
    const state = await f.t.run(ctx => ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.playerId)).unique());
    expect(state?.activeSessionId).toBeUndefined();
    expect(state?.cooldownUntil).toBe(NOW + 60_001);
    expect(await f.owner.query(readSession, { sessionId: f.sessionId })).toMatchObject({ claim: null, seller: null });
    expect(await move(f, { kind: 'cancel' }, 0, NOW + 10)).toMatchObject({ replayed: true });
  });
  test('teknik arama hatası normal bekleme cezası yaratmaz', async () => {
    const f = await fixture();
    await move(f, { kind: 'technical_error' }, 0, NOW + 1);
    const state = await f.t.run(ctx => ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', f.playerId)).unique());
    expect(state?.cooldownUntil).toBe(0);
  });
  test('satın alma ayrılmıştır; tur ve inceleme sınırları korunur', async () => {
    const f = await fixture();
    const session = await stored(f);
    expect(() => nextBrokerageState(session, { kind: 'purchased' } as unknown as BrokerageCommand, NOW)).toThrow('BROKERAGE_RESERVED_TRANSITION');
    const talking: Doc<'brokerageSessions'> = { ...session, status: 'negotiating', turn: 7 };
    expect(() => assertBrokerageTurn(talking, 0, NOW)).not.toThrow();
    expect(() => assertBrokerageTurn({ ...talking, turn: 8 }, 0, NOW)).toThrow();
    expect(() => assertBrokerageTurn({ ...talking, inspectionStatus: 'pending' }, 0, NOW)).toThrow('BROKERAGE_INSPECTION_PENDING');
  });
});

describe('Simsarlık sabit sürüm ve aktif kayıt', () => {
  test('ikinci aktif oturum bağlanamaz ve başarısız işlem geri alınır', async () => {
    const f = await fixture();
    await expect(f.t.run(async ctx => {
      const { _id, _creationTime, ...session } = (await ctx.db.get(f.sessionId))!;
      const second = await ctx.db.insert('brokerageSessions', session);
      const { _id: secretId, _creationTime: secretTime, ...secret } = (await ctx.db.get(f.secretId))!;
      await ctx.db.insert('brokerageSessionSecrets', { ...secret, sessionId: second });
      await attachBrokerageSession(ctx, second, NOW);
    })).rejects.toThrow('BROKERAGE_ACTIVE_SESSION');
    expect(await f.t.run(ctx => ctx.db.query('brokerageSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', f.playerId).eq('status', 'searching')).take(3))).toHaveLength(1);
  });
  test.each(['draft', 'archived'] as const)('%s sürüm yeni aramaya bağlanamaz', async status => {
    const f = await fixture(false);
    await f.t.run(ctx => ctx.db.patch(f.settingsVersionId, { status }));
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_UNPUBLISHED_VERSION');
  });
  test('sürüm, başlangıç becerisi ve gerçeklik tutarsızlıkları reddedilir', async () => {
    const f = await fixture(false);
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { searchConnectionsLevel: 10 }));
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_SKILL_SNAPSHOT_MISMATCH');
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { searchConnectionsLevel: 1, sellerName: 'Yanlış' }));
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_SNAPSHOT_MISMATCH');
    await f.t.run(async ctx => { await ctx.db.patch(f.sessionId, { sellerName: 'Murat' }); await ctx.db.patch(f.secretId, { hasTotalLossHistory: false }); });
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_INVALID_TRUTH');
  });
  test('hazır olma zamanı ve kayıt zamanı sunucu kurallarına uymalı', async () => {
    const f = await fixture(false);
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { searchReadyAt: NOW, opportunityExpiresAt: NOW + DEFAULT_BROKERAGE_SETTINGS.opportunityMs }));
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_INVALID_SESSION');
    await f.t.run(ctx => ctx.db.patch(f.sessionId, { searchReadyAt: NOW + 60_000, opportunityExpiresAt: NOW + 60_000 + DEFAULT_BROKERAGE_SETTINGS.opportunityMs, updatedAt: NOW - 1 }));
    await expect(f.t.run(ctx => attachBrokerageSession(ctx, f.sessionId, NOW))).rejects.toThrow('BROKERAGE_INVALID_SESSION');
  });
  test('yayınlanmış/başvurulan sürüm düzenlenemez; yeni sürüm eski snapshotı değiştirmez', async () => {
    const f = await fixture();
    await expect(f.t.run(ctx => assertBrokerageVersionEditable(ctx, f.settingsVersionId))).rejects.toThrow('BROKERAGE_VERSION_IMMUTABLE');
    await f.t.run(ctx => ctx.db.patch(f.contentVersionId, { status: 'draft' }));
    await expect(f.t.run(ctx => assertBrokerageVersionEditable(ctx, f.contentVersionId))).rejects.toThrow('BROKERAGE_VERSION_IN_USE');
    await f.t.run(ctx => ctx.db.insert('brokerageSettingsVersions', {
      version: 2, status: 'published', settings: { ...DEFAULT_BROKERAGE_SETTINGS, conversationMs: 60_000 },
      createdAt: NOW, createdBy: f.playerId, publishedAt: NOW,
    }));
    expect((await stored(f)).settingsSnapshot.conversationMs).toBe(600_000);
  });
});
