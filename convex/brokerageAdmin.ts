import { v } from 'convex/values';
import { consumeAdminImages } from './uploadSecurity';
import { query, type MutationCtx, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { mutation } from './functions';
import { recordAdminAction, requireAdmin } from './lib/admin';
import { assertBrokerageVersionEditable, brokerageSearchDuration, DEFAULT_BROKERAGE_SETTINGS, validateBrokerageSettings, validateBrokerageSkills } from './lib/brokerage';
import { brokerageDamageClass, brokerageSettings, brokerageSkills, brokerageVersionStatus } from './lib/brokerageValidators';
import { assertBrokerageDraftSize, brokerageContent, brokerageDialogueNode, brokeragePersonality, DEFAULT_BROKERAGE_CONTENT, validateBrokerageContent } from './lib/brokerageContent';
import { brokeragePersonalityTemplate, dialogueChoiceText } from './lib/brokerageNegotiation';

const versionId = v.union(v.id('brokerageSettingsVersions'), v.id('brokerageContentVersions'));
const versionKind = v.union(v.literal('settings'), v.literal('content'));
const metadata = v.object({ id: versionId, kind: versionKind, version: v.number(), status: brokerageVersionStatus,
  revision: v.number(), key: v.string(), title: v.string(), updatedAt: v.number() });
const validation = v.object({ valid: v.boolean(), errors: v.array(v.string()) });
type Version = Doc<'brokerageSettingsVersions'> | Doc<'brokerageContentVersions'>;
type VersionId = Version['_id'];

async function adminAccess(ctx: QueryCtx | MutationCtx) {
  const admin = await requireAdmin(ctx);
  if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
  return admin;
}
async function read(ctx: QueryCtx | MutationCtx, id: VersionId) {
  const row = await ctx.db.get(id);
  if (!row) throw new Error('BROKERAGE_VERSION_UNAVAILABLE');
  return row;
}
function meta(row: Version) {
  return { id: row._id, kind: 'settings' in row ? 'settings' as const : 'content' as const,
    version: row.version, status: row.status, revision: row.revision ?? 0,
    key: 'settings' in row ? 'settings' : row.key,
    title: 'settings' in row ? 'Simsarlık ayarları' : row.npcName,
    updatedAt: row.updatedAt ?? row.createdAt };
}
function revision(row: Version, expected: number) {
  if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER || (row.revision ?? 0) !== expected) throw new Error('BROKERAGE_STALE_REVISION');
  return expected + 1;
}
async function sceneErrors(ctx: QueryCtx | MutationCtx, id?: Id<'_storage'>) {
  if (!id) return ['Yayın için bir sahne görseli gerekli.'];
  const file = await ctx.db.system.get(id);
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.contentType ?? '') || file.size <= 0 || file.size > 10 * 1024 * 1024) return ['Sahne dosyası mevcut, 10 MB altında PNG/JPEG/WebP görsel olmalı.'];
  return [];
}
async function check(ctx: QueryCtx | MutationCtx, row: Version) {
  let errors: string[];
  if ('settings' in row) {
    try { validateBrokerageSettings(row.settings); errors = []; }
    catch { errors = ['Ayarlar geçersiz: alım/satım süreleri, stok dönüş aralığı ve günlük sınırları, 1–8 tur, %0–3 bağlantı etkisi ve dokuz eğitim bedelini kontrol edin.']; }
  } else if (!row.content) errors = ['İçerik verisi eksik; eski kayıt yeni yayın için yeterli değil.'];
  else errors = [...validateBrokerageContent(row.content), ...await sceneErrors(ctx, row.content.sceneStorageId)];
  return { valid: errors.length === 0, errors };
}
async function audit(ctx: MutationCtx, admin: Doc<'players'>, action: 'create' | 'clone' | 'update' | 'publish', before: Version | null, after: Version, sourceVersionId?: VersionId) {
  await ctx.db.insert('brokerageVersionAudits', {
    versionId: after._id, actorId: admin._id, action,
    fromRevision: before ? before.revision ?? 0 : undefined, toRevision: after.revision ?? 0,
    previousStatus: before?.status, nextStatus: after.status, sourceVersionId, createdAt: Date.now(),
    settingsBefore: before && 'settings' in before ? before.settings : undefined,
    settingsAfter: 'settings' in after ? after.settings : undefined,
    contentBefore: before && 'content' in before ? before.content : undefined,
    contentAfter: 'content' in after ? after.content : undefined,
  });
  await recordAdminAction(ctx, admin, { action: `brokerage_${action}`, detail: `${meta(after).kind}:${after._id} v${after.version} r${after.revision ?? 0}` });
}
async function nextVersion(ctx: MutationCtx, kind: 'settings' | 'content', key: string) {
  const latest = kind === 'settings'
    ? await ctx.db.query('brokerageSettingsVersions').withIndex('by_version').order('desc').first()
    : await ctx.db.query('brokerageContentVersions').withIndex('by_key_and_version', q => q.eq('key', key)).order('desc').first();
  const version = (latest?.version ?? 0) + 1;
  if (!Number.isSafeInteger(version)) throw new Error('BROKERAGE_VERSION_LIMIT');
  return version;
}

export const list = query({
  args: { kind: versionKind, limit: v.optional(v.number()) }, returns: v.array(metadata),
  handler: async (ctx, args) => {
    await adminAccess(ctx);
    const limit = args.limit ?? 30;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('BROKERAGE_INVALID_LIMIT');
    const rows = args.kind === 'settings'
      ? await ctx.db.query('brokerageSettingsVersions').withIndex('by_createdAt').order('desc').take(limit)
      : await ctx.db.query('brokerageContentVersions').withIndex('by_createdAt').order('desc').take(limit);
    return rows.map(meta);
  },
});

export const get = query({
  args: { id: versionId }, returns: v.object({ meta: metadata, settings: v.union(v.null(), brokerageSettings), content: v.union(v.null(), brokerageContent) }),
  handler: async (ctx, args) => {
    await adminAccess(ctx);
    const row = await read(ctx, args.id);
    return { meta: meta(row), settings: 'settings' in row ? row.settings : null, content: 'settings' in row ? null : row.content ?? null };
  },
});

export const createDraft = mutation({
  args: { kind: versionKind, key: v.optional(v.string()), personality: v.optional(brokeragePersonality) }, returns: v.object({ id: versionId, revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const template = args.personality ? brokeragePersonalityTemplate(args.personality) : DEFAULT_BROKERAGE_CONTENT;
    const key = args.key?.trim() ?? args.personality ?? 'murat';
    if (args.kind === 'content' && !/^[a-z0-9_-]{1,64}$/.test(key)) throw new Error('BROKERAGE_INVALID_CONTENT_KEY');
    const version = await nextVersion(ctx, args.kind, key);
    const common = { version, status: 'draft' as const, revision: 0, createdAt: Date.now(), createdBy: admin._id, updatedAt: Date.now(), updatedBy: admin._id };
    const id = args.kind === 'settings'
      ? await ctx.db.insert('brokerageSettingsVersions', { ...common, settings: DEFAULT_BROKERAGE_SETTINGS })
      : await ctx.db.insert('brokerageContentVersions', { ...common, key, npcName: template.npcName,
        locationName: template.locationName, content: template });
    await audit(ctx, admin, 'create', null, await read(ctx, id));
    return { id, revision: 0 };
  },
});

export const cloneDraft = mutation({
  args: { id: versionId }, returns: v.object({ id: versionId, revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const source = await read(ctx, args.id);
    if (source.status !== 'published' && source.status !== 'archived') throw new Error('BROKERAGE_CLONE_PUBLISHED_ONLY');
    const kind = 'settings' in source ? 'settings' : 'content';
    const version = await nextVersion(ctx, kind, 'key' in source ? source.key : 'settings');
    const common = { version, status: 'draft' as const, revision: 0, createdAt: Date.now(), createdBy: admin._id, updatedAt: Date.now(), updatedBy: admin._id };
    const id = 'settings' in source
      ? await ctx.db.insert('brokerageSettingsVersions', { ...common, settings: source.settings })
      : await ctx.db.insert('brokerageContentVersions', { ...common, key: source.key, npcName: source.npcName,
        locationName: source.locationName, sceneStorageId: source.sceneStorageId, content: source.content });
    await audit(ctx, admin, 'clone', null, await read(ctx, id), source._id);
    return { id, revision: 0 };
  },
});

export const saveSettings = mutation({
  args: { id: v.id('brokerageSettingsVersions'), expectedRevision: v.number(), settings: brokerageSettings }, returns: v.object({ revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const before = await read(ctx, args.id);
    await assertBrokerageVersionEditable(ctx, args.id);
    const next = revision(before, args.expectedRevision);
    if (args.settings.skillUpgradeCosts.length > 20) throw new Error('BROKERAGE_SETTINGS_TOO_LARGE');
    await ctx.db.patch(args.id, { settings: args.settings, revision: next, updatedAt: Date.now(), updatedBy: admin._id });
    await audit(ctx, admin, 'update', before, await read(ctx, args.id));
    return { revision: next };
  },
});

export const saveContent = mutation({
  args: { id: v.id('brokerageContentVersions'), expectedRevision: v.number(), content: brokerageContent }, returns: v.object({ revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const before = await read(ctx, args.id);
    await assertBrokerageVersionEditable(ctx, args.id);
    const next = revision(before, args.expectedRevision);
    assertBrokerageDraftSize(args.content);
    if (args.content.sceneStorageId && args.content.sceneStorageId !== ('content' in before ? before.content?.sceneStorageId : undefined)) {
      await consumeAdminImages(ctx, admin._id, 'brokerage_scene', String(args.id), [args.content.sceneStorageId]);
    }
    await ctx.db.patch(args.id, { content: args.content, npcName: args.content.npcName, locationName: args.content.locationName,
      sceneStorageId: args.content.sceneStorageId, revision: next, updatedAt: Date.now(), updatedBy: admin._id });
    await audit(ctx, admin, 'update', before, await read(ctx, args.id));
    return { revision: next };
  },
});

export const validate = query({
  args: { id: versionId }, returns: validation,
  handler: async (ctx, args) => { await adminAccess(ctx); return check(ctx, await read(ctx, args.id)); },
});

export const publish = mutation({
  args: { id: versionId, expectedRevision: v.number() }, returns: v.object({ revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await adminAccess(ctx);
    const before = await read(ctx, args.id);
    await assertBrokerageVersionEditable(ctx, args.id);
    const next = revision(before, args.expectedRevision);
    const result = await check(ctx, before);
    if (!result.valid) throw new Error(`BROKERAGE_INVALID_PUBLICATION: ${result.errors.join(' ')}`);
    await ctx.db.patch(args.id, { status: 'published', publishedAt: Date.now(), revision: next, updatedAt: Date.now(), updatedBy: admin._id });
    await audit(ctx, admin, 'publish', before, await read(ctx, args.id));
    return { revision: next };
  },
});

export const preview = query({
  args: { settingsId: v.id('brokerageSettingsVersions'), contentId: v.id('brokerageContentVersions'),
    skills: brokerageSkills, budget: v.number(), damageClass: brokerageDamageClass, path: v.optional(v.array(v.string())) },
  returns: v.object({ valid: v.boolean(), errors: v.array(v.string()), sandbox: v.literal(true), budget: v.number(), damageClass: brokerageDamageClass,
    searchDurationMs: v.union(v.number(), v.null()), sceneUrl: v.union(v.string(), v.null()), currentNode: v.union(brokerageDialogueNode, v.null()),
    transcript: v.array(v.object({ speaker: v.union(v.literal('npc'), v.literal('player')), text: v.string() })),
  }),
  handler: async (ctx, args) => {
    await adminAccess(ctx);
    const settings = await ctx.db.get(args.settingsId), contentVersion = await ctx.db.get(args.contentId);
    if (!settings || !contentVersion) throw new Error('BROKERAGE_VERSION_UNAVAILABLE');
    const inputErrors: string[] = [];
    try { validateBrokerageSkills(args.skills); } catch { inputErrors.push('Altı beceri seviyesi 1–10 arasında tam sayı olmalı.'); }
    if (!Number.isSafeInteger(args.budget) || args.budget < 0) inputErrors.push('Örnek bütçe sıfır veya pozitif tam sayı olmalı.');
    if ((args.path?.length ?? 0) > 8 || args.path?.some(key => key.length > 64)) inputErrors.push('Önizleme yolu en fazla sekiz geçerli cevap kimliği içermeli.');
    if (inputErrors.length) return { valid: false, errors: inputErrors, sandbox: true as const,
      budget: Number.isSafeInteger(args.budget) && args.budget >= 0 ? args.budget : 0,
      damageClass: args.damageClass, searchDurationMs: null, sceneUrl: null, currentNode: null, transcript: [] };
    const settingsCheck = await check(ctx, settings), contentCheck = await check(ctx, contentVersion);
    const errors = [...settingsCheck.errors, ...contentCheck.errors];
    const content = contentVersion.content;
    if (content && settingsCheck.valid) {
      for (const error of validateBrokerageContent(content, settings.settings.maxTurns)) if (!errors.includes(error)) errors.push(error);
    }
    const graphValid = content && validateBrokerageContent(content).length === 0;
    let currentNode = graphValid ? content.nodes.find(node => node.id === content.entryNodeId) ?? null : null;
    const transcript: { speaker: 'npc' | 'player'; text: string }[] = [];
    if (currentNode) transcript.push({ speaker: 'npc', text: currentNode.speech });
    for (const choiceId of args.path ?? []) {
      const choice = currentNode?.choices.find(option => option.id === choiceId);
      if (!choice) { errors.push('Önizleme yolu mevcut düğümde geçerli değil.'); break; }
      if (choice.minimumSkill && args.skills[choice.minimumSkill.skill] < choice.minimumSkill.level) { errors.push('Önizleme seçeneği için beceri seviyesi yetersiz.'); break; }
      if (choice.requiresFact) { errors.push('Bu seçenek doğrulanmış rapor gerektirir; bu içerik önizlemesi rapor üretmez.'); break; }
      transcript.push({ speaker: 'player', text: dialogueChoiceText(choice, args.skills) });
      currentNode = content?.nodes.find(node => node.id === choice.nextNodeId) ?? null;
      if (currentNode) transcript.push({ speaker: 'npc', text: currentNode.speech });
    }
    if ((args.path?.length ?? 0) > settings.settings.maxTurns) errors.push('Önizleme yolu ayarlardaki tur sınırını aşıyor.');
    return { valid: errors.length === 0, errors, sandbox: true as const, budget: args.budget, damageClass: args.damageClass,
      searchDurationMs: settingsCheck.valid ? brokerageSearchDuration(settings.settings.searchMinMs, args.skills.connections, 'normal', settings.settings) : null,
      sceneUrl: content?.sceneStorageId && (await sceneErrors(ctx, content.sceneStorageId)).length === 0 ? await ctx.storage.getUrl(content.sceneStorageId) : null,
      currentNode: currentNode ? { ...currentNode, choices: currentNode.choices.map(choice => ({ ...choice, text: dialogueChoiceText(choice, args.skills) })) } : null, transcript };
  },
});
