import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requireOwner, recordAdminAction } from './lib/admin';
import { compareNativeVersions } from '../shared/mobileVersionPolicy';

const DEFAULT_MINIMUM = '1.0.0';

export const current = query({
  args: {},
  returns: v.object({ minIosVersion: v.string(), minAndroidVersion: v.string() }),
  handler: async ctx => {
    const policy = await ctx.db.query('mobileReleasePolicy')
      .withIndex('by_key', q => q.eq('key', 'current')).unique();
    return {
      minIosVersion: policy?.minIosVersion ?? DEFAULT_MINIMUM,
      minAndroidVersion: policy?.minAndroidVersion ?? DEFAULT_MINIMUM,
    };
  },
});

export const setMinimumVersions = mutation({
  args: { minIosVersion: v.string(), minAndroidVersion: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = await requireOwner(ctx);
    if (compareNativeVersions(args.minIosVersion, args.minIosVersion) === null
      || compareNativeVersions(args.minAndroidVersion, args.minAndroidVersion) === null) {
      throw new Error('Sürüm numarası 1.2.3 biçiminde olmalı.');
    }
    const policy = await ctx.db.query('mobileReleasePolicy')
      .withIndex('by_key', q => q.eq('key', 'current')).unique();
    const value = { minIosVersion: args.minIosVersion, minAndroidVersion: args.minAndroidVersion, updatedAt: Date.now(), updatedBy: owner._id };
    if (policy) await ctx.db.patch(policy._id, value);
    else await ctx.db.insert('mobileReleasePolicy', { key: 'current', ...value });
    await recordAdminAction(ctx, owner, { action: 'mobile_release_policy_updated', detail: `iOS ${args.minIosVersion}, Android ${args.minAndroidVersion}` });
    return null;
  },
});
