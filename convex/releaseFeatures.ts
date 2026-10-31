import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requireAdmin, recordAdminAction } from './lib/admin';

const feature = v.union(v.literal('brokerage'), v.literal('battle_pass'), v.literal('tk_event'));
const state = v.object({ brokerage: v.boolean(), battlePass: v.boolean(), tkEvent: v.boolean() });

export const publicState = query({
  args: {}, returns: state,
  handler: async ctx => {
    const [brokerage, battlePass, tkEvent] = await Promise.all([
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'brokerage')).unique(),
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'battle_pass')).unique(),
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'tk_event')).unique(),
    ]);
    return { brokerage: brokerage?.enabled ?? false, battlePass: battlePass?.enabled ?? false, tkEvent: tkEvent?.enabled ?? false };
  },
});

export const adminState = query({
  args: {}, returns: state,
  handler: async ctx => {
    await requireAdmin(ctx);
    const [brokerage, battlePass, tkEvent] = await Promise.all([
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'brokerage')).unique(),
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'battle_pass')).unique(),
      ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', 'tk_event')).unique(),
    ]);
    return { brokerage: brokerage?.enabled ?? false, battlePass: battlePass?.enabled ?? false, tkEvent: tkEvent?.enabled ?? false };
  },
});

export const setEnabled = mutation({
  args: { feature, enabled: v.boolean() }, returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (args.enabled && args.feature === 'brokerage') {
      const search = await ctx.db.query('brokerageSearchControl').withIndex('by_key', q => q.eq('key', 'current')).unique();
      if (!search?.enabled || search.pauseNewSearches || !search.settingsVersionId || search.candidateIds.length === 0) {
        throw new Error('Simsarlık araması ve araç havuzu hazır değil.');
      }
    }
    if (args.enabled && args.feature === 'battle_pass') {
      const season = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).first();
      if (!season || season.startsAt > Date.now() || season.endsAt <= Date.now()) throw new Error('Aktif Battle Pass sezonu hazır değil.');
    }
    if (args.enabled && args.feature === 'tk_event') {
      const token = await ctx.db.query('tkFeatureSettings').withIndex('by_key', q => q.eq('key', 'tk-token')).unique();
      if (!token?.enabled) throw new Error('TK Jetonu etkinliği henüz hazır değil.');
    }
    const existing = await ctx.db.query('releaseFeatureControls').withIndex('by_key', q => q.eq('key', args.feature)).unique();
    const value = { key: args.feature, enabled: args.enabled, updatedAt: Date.now(), updatedBy: admin._id };
    if (existing) await ctx.db.patch(existing._id, value);
    else await ctx.db.insert('releaseFeatureControls', value);
    await recordAdminAction(ctx, admin, { action: 'release_feature_toggle', detail: `${args.feature}: ${args.enabled ? 'enabled' : 'disabled'}` });
    return null;
  },
});
