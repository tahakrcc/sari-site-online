import { v } from 'convex/values';
import { query, type QueryCtx, type MutationCtx } from './_generated/server';
import { mutation } from './functions';
import type { Doc } from './_generated/dataModel';
import { brokerageSkillKey } from './lib/brokerageContent';
import { brokerageSkills } from './lib/brokerageValidators';
import { INITIAL_BROKERAGE_SKILLS, requireBrokeragePlayer, validateBrokerageSettings, validateBrokerageSkills } from './lib/brokerage';
import { searchControl, searchPlayerState, validateRequestId } from './lib/brokerageSearch';
import { BROKERAGE_SKILL_KEYS, skillEffect } from './lib/brokerageSkills';
import { availableBalance } from './lib/balance';
import { patchPlayerWithMetrics } from './lib/metrics';
import { playerCanTrade } from './lib/players';

const skillRow = v.object({ skill: brokerageSkillKey, level: v.number(), nextLevel: v.union(v.number(), v.null()),
  cost: v.union(v.number(), v.null()), effect: v.string(), nextEffect: v.union(v.string(), v.null()) });
const skillsView = v.object({ skills: brokerageSkills, revision: v.number(), balance: v.number(), enabled: v.boolean(),
  settingsVersionId: v.union(v.id('brokerageSettingsVersions'), v.null()), rows: v.array(skillRow), snapshotNote: v.string() });
const receiptView = v.object({ skill: brokerageSkillKey, fromLevel: v.number(), toLevel: v.number(), cost: v.number(), createdAt: v.number() });

async function currentConfiguration(ctx: QueryCtx | MutationCtx) {
  const control = await searchControl(ctx);
  if (!control?.enabled) return null;
  const settings = await ctx.db.get(control.settingsVersionId);
  if (!settings || settings.status !== 'published' || settings.publishedAt === undefined) throw new Error('BROKERAGE_UNPUBLISHED_SETTINGS');
  validateBrokerageSettings(settings.settings);
  return settings;
}
async function currentView(ctx: QueryCtx | MutationCtx, player: Doc<'players'>) {
  const state = await searchPlayerState(ctx, player._id), config = await currentConfiguration(ctx);
  const skills = state?.skills ?? INITIAL_BROKERAGE_SKILLS;
  validateBrokerageSkills(skills);
  return { skills, revision: state?.revision ?? 0, balance: availableBalance(player), enabled: config !== null,
    settingsVersionId: config?._id ?? null,
    rows: BROKERAGE_SKILL_KEYS.map(skill => ({ skill, level: skills[skill], nextLevel: skills[skill] < 10 ? skills[skill] + 1 : null,
      cost: config && skills[skill] < 10 ? config.settings.skillUpgradeCosts[skills[skill] - 1] : null,
      effect: skillEffect(skill, skills[skill]), nextEffect: skills[skill] < 10 ? skillEffect(skill, skills[skill] + 1) : null })),
    snapshotNote: 'Görüşme becerileri görüşme başlangıcında, bağlantı seviyesi arama başlangıcında sabitlenir. Yükseltme devam eden kaydı değiştirmez.' };
}
const receipt = (row: Doc<'brokerageSkillUpgrades'>) => ({ skill: row.skill, fromLevel: row.fromLevel, toLevel: row.toLevel, cost: row.cost, createdAt: row.createdAt });

// Each row is also the exact next-level quote, bound to revision and settings ID.
export const current = query({
  args: {}, returns: skillsView,
  handler: async ctx => currentView(ctx, await requireBrokeragePlayer(ctx)),
});

export const upgrade = mutation({
  args: { skill: brokerageSkillKey, expectedLevel: v.number(), expectedRevision: v.number(),
    settingsVersionId: v.id('brokerageSettingsVersions'), quotedCost: v.number(), requestId: v.string(), confirmed: v.literal(true) },
  returns: v.object({ current: skillsView, upgrade: receiptView, replayed: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requireBrokeragePlayer(ctx), now = Date.now();
    validateRequestId(args.requestId);
    if (!Number.isSafeInteger(args.expectedLevel) || args.expectedLevel < 1 || args.expectedLevel > 10
      || !Number.isSafeInteger(args.expectedRevision) || args.expectedRevision < 0 || args.expectedRevision >= Number.MAX_SAFE_INTEGER
      || !Number.isSafeInteger(args.quotedCost) || args.quotedCost <= 0) throw new Error('BROKERAGE_INVALID_NUMBER');
    const fingerprint = JSON.stringify([args.skill, args.expectedLevel, args.expectedRevision, args.settingsVersionId, args.quotedCost]);
    const prior = await ctx.db.query('brokerageSkillUpgrades').withIndex('by_playerId_and_requestId', q => q.eq('playerId', player._id).eq('requestId', args.requestId)).unique();
    if (prior) {
      if (prior.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
      return { current: await currentView(ctx, player), upgrade: receipt(prior), replayed: true };
    }
    if (!playerCanTrade(player, now)) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
    const config = await currentConfiguration(ctx);
    if (!config) throw new Error('BROKERAGE_DISABLED');
    if (config._id !== args.settingsVersionId) throw new Error('BROKERAGE_SETTINGS_CHANGED');
    const state = await searchPlayerState(ctx, player._id), skills = state?.skills ?? INITIAL_BROKERAGE_SKILLS;
    validateBrokerageSkills(skills);
    const revision = state?.revision ?? 0, level = skills[args.skill];
    if (revision !== args.expectedRevision || level !== args.expectedLevel) throw new Error('BROKERAGE_STALE_REVISION');
    if (level === 10) throw new Error('BROKERAGE_MAX_SKILL_LEVEL');
    const cost = config.settings.skillUpgradeCosts[level - 1];
    if (cost !== args.quotedCost) throw new Error('BROKERAGE_COST_CHANGED');
    if (availableBalance(player) < cost) throw new Error('BROKERAGE_INSUFFICIENT_BALANCE');
    const upgraded = { ...skills, [args.skill]: level + 1 };
    // player.balance already excludes held/reserved spending in this economy.
    // Use its existing helper once; never subtract reservations again.
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance - cost });
    if (state) await ctx.db.patch(state._id, { skills: upgraded, revision: revision + 1, updatedAt: now });
    else await ctx.db.insert('brokeragePlayers', { playerId: player._id, skills: upgraded, revision: 1, cooldownUntil: 0, updatedAt: now });
    const id = await ctx.db.insert('brokerageSkillUpgrades', { playerId: player._id, requestId: args.requestId, payloadFingerprint: fingerprint,
      skill: args.skill, fromLevel: level, toLevel: level + 1, cost, settingsVersionId: config._id,
      fromRevision: revision, toRevision: revision + 1, balanceAfter: player.balance - cost, createdAt: now });
    return { current: await currentView(ctx, (await ctx.db.get(player._id))!), upgrade: receipt((await ctx.db.get(id))!), replayed: false };
  },
});
