import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import type { Id } from './_generated/dataModel';
import type * as api from './brokerageAdmin';
import schema from './schema';
import { modules } from './test.setup';
import { DEFAULT_BROKERAGE_SETTINGS, INITIAL_BROKERAGE_SKILLS } from './lib/brokerage';
import { DEFAULT_BROKERAGE_CONTENT, validateBrokerageContent } from './lib/brokerageContent';
import { DEFAULT_SALE_BUYER_RESPONSE_LINES, DEFAULT_SALE_SPECIAL_RESPONSE_LINES,
  DEFAULT_SALE_TOPIC_QUESTIONS } from './lib/brokerageSaleDialogue';

type AdminApi = ApiFromModules<{ brokerageAdmin: typeof api }>['brokerageAdmin'];
function q<K extends 'list' | 'get' | 'validate' | 'preview'>(name: K) {
  return makeFunctionReference<'query', FunctionArgs<AdminApi[K]>, FunctionReturnType<AdminApi[K]>>(`brokerageAdmin:${name}`);
}
function m<K extends 'createDraft' | 'cloneDraft' | 'saveSettings' | 'saveContent' | 'publish'>(name: K) {
  return makeFunctionReference<'mutation', FunctionArgs<AdminApi[K]>, FunctionReturnType<AdminApi[K]>>(`brokerageAdmin:${name}`);
}

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const makePlayer = async (role: 'player' | 'admin') => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', { userId, role, displayName: role, username: role,
        avatarInitials: 'AA', city: 'İstanbul', balance: 1_000_000, xp: 0, level: 1, levelTitle: 'Yeni',
        reputationRating: 5, reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
        totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
        profileFrame: 'standard', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: Date.now() });
      return { userId, playerId };
    };
    const admin = await makePlayer('admin'), player = await makePlayer('player');
    const authSessionId = await ctx.db.insert('authSessions', { userId: admin.userId, expirationTime: Date.now() + 100_000 });
    const webSessionId = await ctx.db.insert('adminWebSessions', { playerId: admin.playerId, authSessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 100_000 });
    const imageId = await ctx.storage.store(new Blob(['test image metadata'], { type: 'image/png' }));
    // convex-test storeBlob omits contentType unlike the platform upload path.
    // Complete only the fake system metadata; production validation stays strict.
    await (ctx.db as unknown as { patch(id: Id<'_storage'>, fields: { contentType: string }): Promise<void> }).patch(imageId, { contentType: 'image/png' });
    return { admin, player, authSessionId, webSessionId, imageId };
  });
  const admin = t.withIdentity({ subject: `${ids.admin.userId}|${ids.authSessionId}` });
  return { t, ids, admin };
}
async function drafts(f: Awaited<ReturnType<typeof setup>>) {
  const settings = await f.admin.mutation(m('createDraft'), { kind: 'settings' });
  const content = await f.admin.mutation(m('createDraft'), { kind: 'content', key: 'murat' });
  await f.t.run(async ctx => {
    const existing = await ctx.db.query('adminUploadIntents').withIndex('by_storageId', q => q.eq('storageId', f.ids.imageId)).unique();
    if (existing) return;
    await ctx.db.insert('adminUploadIntents', {
      adminId: f.ids.admin.playerId, authSessionId: f.ids.authSessionId,
      token: crypto.randomUUID(), uploadBoundRequired: true, purpose: 'brokerage_scene',
      targetKey: String(content.id), storageId: f.ids.imageId,
      verifiedAt: Date.now(), expiresAt: Date.now() + 100_000,
    });
  });
  return { settingsId: settings.id as Id<'brokerageSettingsVersions'>, contentId: content.id as Id<'brokerageContentVersions'> };
}
const contentWithImage = (imageId: Id<'_storage'>) => ({ ...structuredClone(DEFAULT_BROKERAGE_CONTENT), sceneStorageId: imageId });

describe('Simsarlık admin erişimi', () => {
  test('altı kişilik şablonu sadece taslak oluşturur; görsel olmadan yayınlanamaz', async () => {
    const f = await setup();
    for (const personality of ['hurried', 'attached', 'experienced', 'skeptical', 'talkative', 'stubborn'] as const) {
      const draft = await f.admin.mutation(m('createDraft'), { kind: 'content', personality });
      const result = await f.admin.query(q('get'), { id: draft.id });
      expect(result.content?.personality).toBe(personality);
      expect(result.meta.status).toBe('draft');
      expect(validateBrokerageContent(result.content!)).toEqual([]);
      await expect(f.admin.mutation(m('publish'), { id: draft.id, expectedRevision: 0 })).rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
    }
  });
  test('anonim, oyuncu ve ikinci doğrulaması olmayan admin her uçtan reddedilir', async () => {
    const f = await setup(), d = await drafts(f);
    const clients = [f.t, f.t.withIdentity({ subject: f.ids.player.userId }), f.t.withIdentity({ subject: f.ids.admin.userId })];
    for (const client of clients) {
      await expect(client.query(q('list'), { kind: 'settings' })).rejects.toThrow();
      await expect(client.query(q('get'), { id: d.settingsId })).rejects.toThrow();
      await expect(client.query(q('validate'), { id: d.contentId })).rejects.toThrow();
      await expect(client.query(q('preview'), { ...d, skills: INITIAL_BROKERAGE_SKILLS, budget: 1_000_000, damageClass: 'none' })).rejects.toThrow();
      await expect(client.mutation(m('createDraft'), { kind: 'settings' })).rejects.toThrow();
      await expect(client.mutation(m('cloneDraft'), { id: d.settingsId })).rejects.toThrow();
      await expect(client.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings: DEFAULT_BROKERAGE_SETTINGS })).rejects.toThrow();
      await expect(client.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: DEFAULT_BROKERAGE_CONTENT })).rejects.toThrow();
      await expect(client.mutation(m('publish'), { id: d.settingsId, expectedRevision: 0 })).rejects.toThrow();
    }
  });
  test.each(['expired', 'inactive', 'deletion_pending'] as const)('%s oturum yönetemez', async kind => {
    const f = await setup();
    await f.t.run(async ctx => {
      if (kind === 'deletion_pending') await ctx.db.patch(f.ids.admin.playerId, { accountStatus: 'deletion_pending' });
      else await ctx.db.patch(f.ids.webSessionId, kind === 'expired' ? { verifiedUntil: Date.now() - 1 } : { active: false });
    });
    await expect(f.admin.mutation(m('createDraft'), { kind: 'settings' })).rejects.toThrow();
  });
});

describe('Simsarlık taslak ve değişmez yayın', () => {
  test('satış yolculuğu ve stok beklemesi panel sürümünde doğrulanır', async () => {
    const f = await setup(), d = await drafts(f);
    const settings = { ...DEFAULT_BROKERAGE_SETTINGS,
      saleTravelMinMs: 10_000, saleTravelMaxMs: 20_000,
      saleStockMinHours: 12, saleStockMaxHours: 36,
      saleBuyerBudgetPercents: { emre: 87, kemal: 90, murat: 91, selim: 86, hasan: 89, orhan: 83 },
      saleBuyerWeights: { emre: 1, kemal: 1, murat: 0, selim: 1, hasan: 1, orhan: 1 } };
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: true });
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 1,
      settings: { ...settings, saleStockMinHours: 40 } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 2 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 2,
      settings: { ...settings, saleBuyerBudgetPercents: { ...settings.saleBuyerBudgetPercents, murat: 121 } } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
  });
  test('taslak kaydı yayın değildir; revizyon çakışması veri ezmez', async () => {
    const f = await setup(), d = await drafts(f);
    const changed = { ...DEFAULT_BROKERAGE_SETTINGS, cooldownMs: 120_000 };
    expect(await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings: changed })).toEqual({ revision: 1 });
    await expect(f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings: DEFAULT_BROKERAGE_SETTINGS })).rejects.toThrow('BROKERAGE_STALE_REVISION');
    expect(await f.admin.query(q('get'), { id: d.settingsId })).toMatchObject({ meta: { status: 'draft', revision: 1 }, settings: { cooldownMs: 120_000 } });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 0 })).rejects.toThrow('BROKERAGE_STALE_REVISION');
  });
  test('yayın değişmez; klon yeni kimlik/sürümle taslak olur ve tam değişiklik kaydı tutulur', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 0 });
    await expect(f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 1, settings: DEFAULT_BROKERAGE_SETTINGS })).rejects.toThrow('BROKERAGE_VERSION_IMMUTABLE');
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 })).rejects.toThrow('BROKERAGE_VERSION_IMMUTABLE');
    const clone = await f.admin.mutation(m('cloneDraft'), { id: d.settingsId });
    expect(clone.id).not.toBe(d.settingsId);
    expect(await f.admin.query(q('get'), { id: clone.id })).toMatchObject({ meta: { status: 'draft', version: 2, revision: 0 } });
    await f.admin.mutation(m('saveSettings'), { id: clone.id as Id<'brokerageSettingsVersions'>, expectedRevision: 0, settings: { ...DEFAULT_BROKERAGE_SETTINGS, cooldownMs: 1 } });
    expect(await f.admin.query(q('get'), { id: d.settingsId })).toMatchObject({ settings: { cooldownMs: 60_000 } });
    const audit = await f.t.run(ctx => ctx.db.query('brokerageVersionAudits').withIndex('by_versionId_and_createdAt', q => q.eq('versionId', clone.id)).order('desc').take(5));
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({ action: 'update', fromRevision: 0, toRevision: 1, settingsBefore: { cooldownMs: 60_000 }, settingsAfter: { cooldownMs: 1 } });
    expect(audit[1]).toMatchObject({ action: 'clone', sourceVersionId: d.settingsId });
  });
  test('geçersiz ayar taslağı saklanabilir fakat yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings: { ...DEFAULT_BROKERAGE_SETTINGS, searchMinMs: -1 } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 })).rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
  });
  test('geçersiz satış ekspertizi ve NPC açılış metni yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS, saleInspectionPremiumPercent: 99 } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 1,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS,
        saleBuyerOpeningLines: { emre: 'Kısa', kemal: 'Geçerli açılış metni.',
          murat: 'Geçerli açılış metni.', selim: 'Geçerli açılış metni.',
          hasan: 'Geçerli açılış metni.', orhan: 'Geçerli açılış metni.' } } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
  });
  test('geçersiz Sistem Pazarı fiyat yüzdesi yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS, saleStockListingPercent: 151 } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
  });
  test('çok kısa NPC yanıtı yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS,
        saleBuyerResponseLines: { ...DEFAULT_SALE_BUYER_RESPONSE_LINES,
          murat: { ...DEFAULT_SALE_BUYER_RESPONSE_LINES.murat, angry: 'Kısa' } } } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
  });
  test('tek seçenekli veya boş konu sorusu yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS,
        saleTopicQuestions: { ...DEFAULT_SALE_TOPIC_QUESTIONS, body: ['Tek soru yeterli mi?'] } } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
  });
  test('boş özel yanıt yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0,
      settings: { ...DEFAULT_BROKERAGE_SETTINGS,
        saleSpecialResponseLines: { ...DEFAULT_SALE_SPECIAL_RESPONSE_LINES, buyerLeaves: '' } } });
    expect(await f.admin.query(q('validate'), { id: d.settingsId })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: d.settingsId, expectedRevision: 1 }))
      .rejects.toThrow('BROKERAGE_INVALID_PUBLICATION');
  });
  test('görsel eksik veya yanlış tipteyse içerik yayınlanamaz', async () => {
    const f = await setup(), d = await drafts(f);
    expect(await f.admin.query(q('validate'), { id: d.contentId })).toMatchObject({ valid: false });
    const wrong = await f.t.run(ctx => ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' })));
    await expect(f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: contentWithImage(wrong) })).rejects.toThrow('Fotoğraflardan biri doğrulanmadı');
    await f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: contentWithImage(f.ids.imageId) });
    expect(await f.admin.query(q('validate'), { id: d.contentId })).toEqual({ valid: true, errors: [] });
    await f.admin.mutation(m('publish'), { id: d.contentId, expectedRevision: 1 });
    expect(await f.admin.query(q('get'), { id: d.contentId })).toMatchObject({ meta: { status: 'published', revision: 2 } });
    await expect(f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 2, content: DEFAULT_BROKERAGE_CONTENT })).rejects.toThrow('BROKERAGE_VERSION_IMMUTABLE');
  });
  test('eksik eski içerik klonlanır ama yeniden yayınlanamaz', async () => {
    const f = await setup();
    const id = await f.t.run(ctx => ctx.db.insert('brokerageContentVersions', {
      key: 'legacy', version: 1, status: 'published', npcName: 'Eski', locationName: 'Mekân', createdAt: Date.now(), createdBy: f.ids.admin.playerId,
    }));
    const clone = await f.admin.mutation(m('cloneDraft'), { id });
    expect(await f.admin.query(q('validate'), { id: clone.id })).toMatchObject({ valid: false });
    await expect(f.admin.mutation(m('publish'), { id: clone.id, expectedRevision: 0 })).rejects.toThrow('İçerik verisi eksik');
  });
  test('liste sınırlı; içerik anahtarı ve taslak büyüklüğü korunur', async () => {
    const f = await setup();
    await drafts(f); await drafts(f);
    expect(await f.admin.query(q('list'), { kind: 'settings', limit: 1 })).toHaveLength(1);
    await expect(f.admin.query(q('list'), { kind: 'content', limit: 51 })).rejects.toThrow('BROKERAGE_INVALID_LIMIT');
    await expect(f.admin.mutation(m('createDraft'), { kind: 'content', key: '../a' })).rejects.toThrow('BROKERAGE_INVALID_CONTENT_KEY');
    const d = await drafts(f);
    await expect(f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: { ...DEFAULT_BROKERAGE_CONTENT, nodes: Array(41).fill(DEFAULT_BROKERAGE_CONTENT.nodes[0]) } })).rejects.toThrow('BROKERAGE_CONTENT_TOO_LARGE');
  });
});

describe('Diyalog yayın doğrulaması', () => {
  test('örnek ağ geçerli', () => expect(validateBrokerageContent(DEFAULT_BROKERAGE_CONTENT)).toEqual([]));
  test.each(['missing', 'duplicate', 'cycle', 'unreachable', 'two_options', 'locked', 'only_exit_free', 'bad_range', 'long_text', 'dead_end'] as const)('%s ağ hatası yayınlanamaz', defect => {
    const content = structuredClone(DEFAULT_BROKERAGE_CONTENT);
    switch (defect) {
      case 'missing': content.nodes[0].choices[0].nextNodeId = 'missing'; break;
      case 'duplicate': content.nodes[1].id = 'hello'; break;
      case 'cycle': content.nodes[1].choices[0].nextNodeId = 'hello'; break;
      case 'unreachable': content.nodes.push({ id: 'unused', speech: 'Ulaşılamıyor', kind: 'exit', opensOffers: false, choices: [] }); break;
      case 'two_options': content.nodes[0].choices.pop(); break;
      case 'locked': content.nodes[0].choices.forEach(choice => { choice.minimumSkill = { skill: 'bargaining', level: 10 }; }); break;
      case 'only_exit_free': content.nodes[0].choices.slice(0, 2).forEach(choice => { choice.minimumSkill = { skill: 'bargaining', level: 10 }; }); break;
      case 'bad_range': content.honestyMin = 101; break;
      case 'long_text': content.nodes[0].speech = 'x'.repeat(241); break;
      case 'dead_end': content.nodes[1].choices = []; break;
    }
    expect(validateBrokerageContent(content).length).toBeGreaterThan(0);
  });
});

describe('Salt okunur yönetici önizlemesi', () => {
  test('konuşma yolu, beceri ve örnek risk/bütçe gerçek para veya araç yaratmaz', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: contentWithImage(f.ids.imageId) });
    const snapshot = () => f.t.run(async ctx => ({
      player: await ctx.db.get(f.ids.admin.playerId),
      sessions: await ctx.db.query('brokerageSessions').take(10), vehicles: await ctx.db.query('vehicles').take(10),
      transactions: await ctx.db.query('transactions').take(10), audits: await ctx.db.query('brokerageVersionAudits').take(10),
      adminActions: await ctx.db.query('adminActions').take(10),
    }));
    const before = await snapshot();
    const result = await f.admin.query(q('preview'), { ...d, skills: { ...INITIAL_BROKERAGE_SKILLS, connections: 10 }, budget: 1_000_000, damageClass: 'total_loss', path: ['history', 'offer'] });
    expect(result).toMatchObject({ valid: true, sandbox: true, budget: 1_000_000, damageClass: 'total_loss', searchDurationMs: 21_900, currentNode: { kind: 'agreement' } });
    expect(result.transcript).toHaveLength(5);
    expect(await snapshot()).toEqual(before);
  });
  test('beceri kilidi, yanlış yol ve geçersiz test girdisi hata listesi döndürür', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: contentWithImage(f.ids.imageId) });
    const args = { ...d, skills: INITIAL_BROKERAGE_SKILLS, budget: 100, damageClass: 'none' as const };
    expect(await f.admin.query(q('preview'), { ...args, path: ['history', 'reason'] })).toMatchObject({ valid: false, currentNode: { id: 'price' } });
    expect(await f.admin.query(q('preview'), { ...args, path: ['missing'] })).toMatchObject({ valid: false });
    expect(await f.admin.query(q('preview'), { ...args, budget: -1 })).toMatchObject({ valid: false, currentNode: null });
    expect(await f.admin.query(q('preview'), { ...args, skills: { ...INITIAL_BROKERAGE_SKILLS, persuasion: 99 } })).toMatchObject({ valid: false, currentNode: null });
  });
  test('seçilen ayarın tur sınırı tüm diyalog ağacına uygulanır', async () => {
    const f = await setup(), d = await drafts(f);
    await f.admin.mutation(m('saveContent'), { id: d.contentId, expectedRevision: 0, content: contentWithImage(f.ids.imageId) });
    await f.admin.mutation(m('saveSettings'), { id: d.settingsId, expectedRevision: 0, settings: { ...DEFAULT_BROKERAGE_SETTINGS, maxTurns: 1 } });
    const result = await f.admin.query(q('preview'), { ...d, skills: INITIAL_BROKERAGE_SKILLS, budget: 1_000_000, damageClass: 'none' });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('1 oyuncu turunu');
  });
});
