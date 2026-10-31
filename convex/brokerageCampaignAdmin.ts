import { v } from 'convex/values';
import { makeFunctionReference, type FunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, type MutationCtx, type QueryCtx } from './_generated/server';
import { mutation, internalMutation } from './functions';
import type { Doc } from './_generated/dataModel';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { searchControl, validatedCandidate } from './lib/brokerageSearch';
const boundaryJob = makeFunctionReference<'mutation', { id: import('./_generated/dataModel').Id<'brokerageCampaigns'>; at: number }, null>('brokerageCampaignAdmin:refreshBoundary') as unknown as FunctionReference<'mutation', 'internal', { id: import('./_generated/dataModel').Id<'brokerageCampaigns'>; at: number }, null>;

const fields = { name: v.string(), startsAt: v.number(), endsAt: v.number(), priority: v.number(), candidateIds: v.array(v.id('brokerageCandidates')) };
const view = v.object({ ...fields, id: v.id('brokerageCampaigns'), status: v.union(v.literal('draft'), v.literal('published'), v.literal('disabled')),
  revision: v.number(), startedCount: v.number(), foundCount: v.number(), purchasedCount: v.number(), createdAt: v.number(), updatedAt: v.number() });
const asView = (r: Doc<'brokerageCampaigns'>) => ({ id: r._id, name: r.name, startsAt: r.startsAt, endsAt: r.endsAt, priority: r.priority,
  candidateIds: r.candidateIds, status: r.status, revision: r.revision, startedCount: r.startedCount, foundCount: r.foundCount,
  purchasedCount: r.purchasedCount, createdAt: r.createdAt, updatedAt: r.updatedAt });
async function access(ctx: QueryCtx | MutationCtx) {
  const admin = await requireAdmin(ctx);
  if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
  return admin;
}
function validate(input: { name: string; startsAt: number; endsAt: number; priority: number; candidateIds: unknown[] }) {
  if (!input.name.trim() || input.name.length > 80 || !Number.isSafeInteger(input.startsAt) || !Number.isSafeInteger(input.endsAt)
    || input.startsAt < 0 || input.endsAt <= input.startsAt || input.endsAt - input.startsAt > 31 * 86400000
    || !Number.isSafeInteger(input.priority) || input.priority < 0 || input.priority > 1000
    || input.candidateIds.length > 40 || new Set(input.candidateIds).size !== input.candidateIds.length) throw new Error('BROKERAGE_INVALID_CAMPAIGN');
}
function revision(row: Doc<'brokerageCampaigns'>, expected: number) {
  if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER || row.revision !== expected) throw new Error('BROKERAGE_STALE_REVISION');
}
async function audit(ctx: MutationCtx, actor: Doc<'players'>, action: string, before: Doc<'brokerageCampaigns'> | null, after: Doc<'brokerageCampaigns'>) {
  await ctx.db.insert('brokerageCampaignAudits', { campaignId: after._id, actorId: actor._id, action,
    ...(before ? { before: JSON.stringify(asView(before)) } : {}), after: JSON.stringify(asView(after)), createdAt: Date.now() });
  await recordAdminAction(ctx, actor, { action: `brokerage_campaign_${action}`, detail: `${after._id} · ${after.name}` });
}
export const list = query({
  args: { paginationOpts: paginationOptsValidator }, returns: paginationResultValidator(view),
  handler: async (ctx, args) => {
    await access(ctx);
    if (args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 100) throw new Error('BROKERAGE_PAGE_LIMIT');
    const page = await ctx.db.query('brokerageCampaigns').withIndex('by_createdAt').order('desc').paginate(args.paginationOpts);
    return { ...page, page: page.page.map(asView) };
  },
});
export const saveDraft = mutation({
  args: { ...fields, id: v.optional(v.id('brokerageCampaigns')), expectedRevision: v.number() }, returns: view,
  handler: async (ctx, args) => {
    const actor = await access(ctx), now = Date.now(); validate(args);
    const before = args.id ? await ctx.db.get(args.id) : null;
    if (args.id && !before) throw new Error('BROKERAGE_CAMPAIGN_UNAVAILABLE');
    if (before) { revision(before, args.expectedRevision); if (before.status !== 'draft') throw new Error('BROKERAGE_CAMPAIGN_IMMUTABLE'); }
    else {
      if (args.expectedRevision !== 0) throw new Error('BROKERAGE_STALE_REVISION');
      if ((await ctx.db.query('brokerageCampaigns').withIndex('by_status', q => q.eq('status', 'draft')).take(100)).length >= 100) throw new Error('BROKERAGE_DRAFT_LIMIT');
    }
    const data = { name: args.name.trim(), startsAt: args.startsAt, endsAt: args.endsAt, priority: args.priority, candidateIds: args.candidateIds, updatedAt: now };
    const id = before ? before._id : await ctx.db.insert('brokerageCampaigns', { ...data, status: 'draft', revision: 0,
      createdAt: now, createdBy: actor._id, startedCount: 0, foundCount: 0, purchasedCount: 0 });
    if (before) await ctx.db.patch(id, { ...data, revision: before.revision + 1 });
    const after = (await ctx.db.get(id))!; await audit(ctx, actor, 'draft', before, after); return asView(after);
  },
});
export const publish = mutation({
  args: { id: v.id('brokerageCampaigns'), expectedRevision: v.number() }, returns: view,
  handler: async (ctx, args) => {
    const actor = await access(ctx), now = Date.now(), before = await ctx.db.get(args.id);
    if (!before) throw new Error('BROKERAGE_CAMPAIGN_UNAVAILABLE'); revision(before, args.expectedRevision); validate(before);
    if (before.status !== 'draft') throw new Error('BROKERAGE_CAMPAIGN_IMMUTABLE');
    if (before.startsAt < now || before.endsAt <= now || before.startsAt > now + 366 * 86400000) throw new Error('BROKERAGE_CAMPAIGN_TIME');
    const control = await searchControl(ctx), settings = control ? await ctx.db.get(control.settingsVersionId) : null;
    if (!settings || settings.status !== 'published') throw new Error('BROKERAGE_UNPUBLISHED_SETTINGS');
    const ids = before.candidateIds.length ? before.candidateIds : control!.candidateIds;
    if (!ids.length || ids.length > 40) throw new Error('BROKERAGE_INVALID_POOL');
    for (const id of ids) { const c = await ctx.db.get(id); if (!c) throw new Error('BROKERAGE_MISSING_CANDIDATE'); await validatedCandidate(ctx, c, settings.settings.maxTurns); }
    const registry = await ctx.db.query('brokerageCampaignControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
    const rows = await Promise.all((registry?.campaignIds ?? []).slice(0, 41).map(id => ctx.db.get(id)));
    const retained = rows.filter((r): r is Doc<'brokerageCampaigns'> => !!r && r.status === 'published' && r.endsAt > now).map(r => r._id);
    if (retained.length >= 40) throw new Error('BROKERAGE_CAMPAIGN_LIMIT');
    const campaignIds = [...retained, before._id];
    if (registry) await ctx.db.patch(registry._id, { campaignIds }); else await ctx.db.insert('brokerageCampaignControl', { key: 'current', campaignIds });
    await ctx.db.patch(before._id, { status: 'published', revision: before.revision + 1, updatedAt: now });
    await ctx.scheduler.runAt(before.startsAt, boundaryJob, { id: before._id, at: before.startsAt });
    await ctx.scheduler.runAt(before.endsAt, boundaryJob, { id: before._id, at: before.endsAt });
    const after = (await ctx.db.get(before._id))!; await audit(ctx, actor, 'publish', before, after); return asView(after);
  },
});
export const preview = query({
  args: { id: v.id('brokerageCampaigns') },
  returns: v.object({ campaign: view, valid: v.boolean(), errors: v.array(v.string()), inheritsNormalRisk: v.boolean(),
    overlaps: v.array(v.object({ id: v.id('brokerageCampaigns'), name: v.string(), priority: v.number() })), rule: v.string() }),
  handler: async (ctx, args) => {
    await access(ctx); const row = await ctx.db.get(args.id);
    if (!row) throw new Error('BROKERAGE_CAMPAIGN_UNAVAILABLE');
    const errors: string[] = [];
    try {
      validate(row);
      const control = await searchControl(ctx), settings = control ? await ctx.db.get(control.settingsVersionId) : null;
      if (!settings || settings.status !== 'published') throw new Error('BROKERAGE_UNPUBLISHED_SETTINGS');
      const ids = row.candidateIds.length ? row.candidateIds : control!.candidateIds;
      if (!ids.length || ids.length > 40) throw new Error('BROKERAGE_INVALID_POOL');
      for (const id of ids) { const c = await ctx.db.get(id); if (!c) throw new Error('BROKERAGE_MISSING_CANDIDATE'); await validatedCandidate(ctx, c, settings.settings.maxTurns); }
      if (row.status === 'draft' && (row.startsAt < Date.now() || row.startsAt > Date.now() + 366 * 86400000)) throw new Error('BROKERAGE_CAMPAIGN_TIME');
    } catch (error) { errors.push(error instanceof Error ? error.message : 'BROKERAGE_INVALID_CAMPAIGN'); }
    const registry = await ctx.db.query('brokerageCampaignControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
    const rows = await Promise.all((registry?.campaignIds ?? []).slice(0, 40).map(id => ctx.db.get(id)));
    const overlaps = rows.filter((r): r is Doc<'brokerageCampaigns'> => !!r && r._id !== row._id && r.status === 'published' && r.startsAt < row.endsAt && row.startsAt < r.endsAt)
      .map(r => ({ id: r._id, name: r.name, priority: r.priority }));
    return { campaign: asView(row), valid: errors.length === 0, errors, overlaps, inheritsNormalRisk: !row.candidateIds.length,
      rule: 'En yüksek öncelik; eşitlikte erken başlangıç, sonra sabit kimlik. Kazanan kampanyanın hakkı tüketilmişse normal havuz. Özel, temiz araç garantisi değildir.' };
  },
});
export const disable = mutation({
  args: { id: v.id('brokerageCampaigns'), expectedRevision: v.number() }, returns: view,
  handler: async (ctx, args) => {
    const actor = await access(ctx), before = await ctx.db.get(args.id);
    if (!before) throw new Error('BROKERAGE_CAMPAIGN_UNAVAILABLE'); revision(before, args.expectedRevision);
    if (before.status !== 'disabled') {
      const registry = await ctx.db.query('brokerageCampaignControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      if (registry) await ctx.db.patch(registry._id, { campaignIds: registry.campaignIds.filter(id => id !== before._id) });
      await ctx.db.patch(before._id, { status: 'disabled', revision: before.revision + 1, updatedAt: Date.now() });
      await audit(ctx, actor, 'disable', before, (await ctx.db.get(before._id))!);
    }
    return asView((await ctx.db.get(before._id))!);
  },
});
export const encounters = query({
  args: { id: v.id('brokerageCampaigns'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ playerId: v.id('players'), sessionId: v.id('brokerageSessions'), consumedAt: v.number() })),
  handler: async (ctx, args) => {
    await access(ctx);
    if (args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 100) throw new Error('BROKERAGE_PAGE_LIMIT');
    const page = await ctx.db.query('brokerageCampaignClaims').withIndex('by_campaignId_and_consumedAt', q => q.eq('campaignId', args.id)).order('desc').paginate(args.paginationOpts);
    return { ...page, page: page.page.map(({ playerId, sessionId, consumedAt }) => ({ playerId, sessionId, consumedAt })) };
  },
});

// Reactive subscriptions need a document change at window boundaries. This job
// has no notification or reward side effects and can safely run repeatedly.
export const refreshBoundary = internalMutation({
  args: { id: v.id('brokerageCampaigns'), at: v.number() }, returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (row?.status === 'published' && (args.at === row.startsAt || args.at === row.endsAt)
      && Date.now() >= args.at && (row.clockTickAt ?? -1) < args.at) await ctx.db.patch(row._id, { clockTickAt: args.at });
    return null;
  },
});
