import { mutation } from './functions';
import { v } from 'convex/values';

import { query } from './_generated/server';
import { insertNotification } from './lib/commonCounters';
import { levelUpBonus } from './lib/leveling';
import { applyXpAndPatch } from './lib/playerXp';
import { currentPlayer, requirePlayer } from './lib/players';
import { notifyLevelUp } from './lib/trade';
import { hasUnlimitedMoney } from '../shared/economyPrivileges';

const FEEDBACK_CASH_REWARD = 250_000;
const FEEDBACK_XP_REWARD = 50;
const MAX_COMMENT_LENGTH = 500;
const MAX_APP_VERSION_LENGTH = 50;

const feedbackCategory = v.union(
  v.literal('gameplay'),
  v.literal('market'),
  v.literal('design'),
  v.literal('bug'),
);

const statusResult = v.union(v.null(), v.object({
  submitted: v.boolean(),
  rewardedAt: v.union(v.number(), v.null()),
}));

export const status = query({
  args: {},
  returns: statusResult,
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const feedback = await ctx.db
      .query('appFeedback')
      .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
      .unique();
    return {
      submitted: Boolean(feedback),
      rewardedAt: feedback?.rewardedAt ?? null,
    };
  },
});

export const submit = mutation({
  args: {
    rating: v.number(),
    category: feedbackCategory,
    comment: v.optional(v.string()),
    appVersion: v.optional(v.string()),
  },
  returns: v.object({
    rewarded: v.boolean(),
    cash: v.number(),
    xp: v.number(),
    rewardedAt: v.number(),
  }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const existing = await ctx.db
      .query('appFeedback')
      .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
      .unique();
    if (existing) {
      return { rewarded: false, cash: 0, xp: 0, rewardedAt: existing.rewardedAt };
    }

    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) {
      throw new Error('Puan 1 ile 5 arasında olmalıdır.');
    }
    const comment = args.comment?.trim();
    if (comment && comment.length > MAX_COMMENT_LENGTH) {
      throw new Error(`Yorum en fazla ${MAX_COMMENT_LENGTH} karakter olabilir.`);
    }
    const appVersion = args.appVersion?.trim();
    if (appVersion && appVersion.length > MAX_APP_VERSION_LENGTH) {
      throw new Error('Uygulama sürümü geçersiz.');
    }

    const now = Date.now();
    const cashReward = hasUnlimitedMoney(player) ? 0 : FEEDBACK_CASH_REWARD;
    const xpResult = await applyXpAndPatch(
      ctx,
      player,
      [{ reason: 'achievement', label: 'Oyun geri bildirimi', amount: FEEDBACK_XP_REWARD }],
      (xp) => {
        const bonus = levelUpBonus(player.level, xp.level);
        return hasUnlimitedMoney(player)
          ? { balance: player.balance }
          : { balance: player.balance + FEEDBACK_CASH_REWARD + bonus };
      },
    );
    await notifyLevelUp(
      ctx,
      player._id,
      xpResult.level,
      hasUnlimitedMoney(player) ? 0 : levelUpBonus(player.level, xpResult.level),
      now,
    );
    await ctx.db.insert('appFeedback', {
      playerId: player._id,
      rating: args.rating,
      category: args.category,
      comment: comment || undefined,
      appVersion: appVersion || undefined,
      rewardedAt: now,
    });
    await insertNotification(ctx, {
      playerId: player._id,
      type: 'app_feedback_reward',
      title: 'Geri bildirim ödülü alındı',
      message: cashReward > 0
        ? `Oyunu geliştirmemize yardım ettiğin için +${cashReward.toLocaleString('tr-TR')} ₺ ve +${FEEDBACK_XP_REWARD} XP hesabına eklendi.`
        : `Oyunu geliştirmemize yardım ettiğin için +${FEEDBACK_XP_REWARD} XP hesabına eklendi.`,
      read: false,
      createdAt: now,
    });

    return {
      rewarded: true,
      cash: cashReward,
      xp: FEEDBACK_XP_REWARD,
      rewardedAt: now,
    };
  },
});
