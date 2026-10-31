import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';

import { env, query } from './_generated/server';
import { internal } from './_generated/api';
import type { MutationCtx, QueryCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { calendarDayKey } from './lib/calendar';
import { requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import {
  AD_REWARD_INTENT_TTL_MS,
  MAX_REWARDED_ADS_PER_DAY,
  PROMOTION_DURATION_HOURS,
  PROMOTION_DURATION_MS,
} from '../shared/promotionConfig';
import { adjustPromotionBalance, availablePromotionBalance } from './lib/commonCounters';
import { hasUnlimitedPromotions, UNLIMITED_PROMOTION_RIGHTS } from '../shared/economyPrivileges';

async function assertOwnedActiveListing(ctx: MutationCtx, playerId: Id<'players'>, listingGameId: string) {
  const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
  if (!listing || listing.status !== 'active') throw new Error('Yalnızca aktif bir ilan öne çıkarılabilir.');
  if (listing.sellerId !== playerId) throw new Error('Yalnızca kendi ilanınızı öne çıkarabilirsiniz.');
  return listing;
}

const dailyRewardLimit = (_ctx: MutationCtx | QueryCtx, _playerId: Id<'players'>, _dayKey: string) =>
  MAX_REWARDED_ADS_PER_DAY;

const extendedPromotionExpiry = (now: number, currentExpiry?: number) =>
  Math.max(now, currentExpiry ?? 0) + PROMOTION_DURATION_MS;

export const status = query({
  // refreshDay: istemci UTC gün-tazeleme anahtarı (calendarDayKey ile aynı; günlük hak
  // sıfırlaması UTC gece yarısında reaktif olur). Opaque token; handler yok sayar.
  args: { refreshDay: v.optional(v.string()) },
  returns: v.object({ usedToday: v.number(), remainingToday: v.number(), dailyLimit: v.number(), availablePackageRights: v.number() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const now = Date.now();
    const dayKey = calendarDayKey(now);
    const dailyLimit = await dailyRewardLimit(ctx, player._id, dayKey);
    const [rewards, availablePackageRights] = await Promise.all([
      ctx.db.query('adRewardTransactions').withIndex('by_player_and_day', (q) => q.eq('playerId', player._id).eq('dayKey', dayKey)).take(dailyLimit + 1),
      // Paketlerden gelen haklar satın alındıkça birikir; toplamı 2 ile veya
      // başka bir uygulama kotasıyla sınırlamayız.
      hasUnlimitedPromotions(player)
        ? Promise.resolve(UNLIMITED_PROMOTION_RIGHTS)
        : availablePromotionBalance(ctx, player._id),
    ]);
    return {
      usedToday: rewards.length,
      remainingToday: Math.max(0, dailyLimit - rewards.length),
      dailyLimit,
      availablePackageRights,
    };
  },
});

export const createRewardIntent = mutation({
  args: { listingGameId: v.string() },
  returns: v.object({ nonce: v.string(), accountToken: v.string(), expiresAt: v.number(), resumed: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'createAdRewardIntent', 6, 60_000);
    await assertOwnedActiveListing(ctx, player._id, args.listingGameId);
    const now = Date.now();
    const dayKey = calendarDayKey(now);
    const dailyLimit = await dailyRewardLimit(ctx, player._id, dayKey);
    const existing = await ctx.db.query('adRewardIntents').withIndex('by_player_listing_pending', q =>
      q.eq('playerId', player._id).eq('listingGameId', args.listingGameId).eq('completedAt', undefined).gt('expiresAt', now)).first();
    if (existing && player.iapAccountToken) return { nonce: existing.nonce, accountToken: player.iapAccountToken, expiresAt: existing.expiresAt, resumed: true };
    const [completed, pending] = await Promise.all([
      ctx.db.query('adRewardTransactions').withIndex('by_player_and_day', (q) => q.eq('playerId', player._id).eq('dayKey', dayKey)).take(dailyLimit + 1),
      ctx.db.query('adRewardIntents').withIndex('by_player_day_pending', q => q.eq('playerId', player._id).eq('dayKey', dayKey).eq('completedAt', undefined).gt('expiresAt', now)).take(dailyLimit + 1),
    ]);
    const livePending = pending.filter((intent) => !intent.completedAt && intent.expiresAt > now).length;
    if (completed.length + livePending >= dailyLimit) throw new Error(`Günlük ${dailyLimit} reklam hakkını kullandınız.`);
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    const nonce = crypto.randomUUID();
    const expiresAt = now + AD_REWARD_INTENT_TTL_MS;
    await ctx.db.insert('adRewardIntents', { playerId: player._id, listingGameId: args.listingGameId, nonce, dayKey, expiresAt });
    return { nonce, accountToken, expiresAt, resumed: false };
  },
});

export const pendingIntent = query({
  args: { listingGameId: v.string(), refreshKey: v.optional(v.number()) },
  returns: v.union(v.null(), v.object({ nonce: v.string(), expiresAt: v.number() })),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('adRewardIntents').withIndex('by_player_listing_pending', q =>
      q.eq('playerId', player._id).eq('listingGameId', args.listingGameId).eq('completedAt', undefined).gt('expiresAt', Date.now())).first();
    return intent ? { nonce: intent.nonce, expiresAt: intent.expiresAt } : null;
  },
});

export const intentStatus = query({
  args: { nonce: v.string(), refreshKey: v.optional(v.number()) },
  returns: v.object({ state: v.union(v.literal('pending'), v.literal('completed'), v.literal('expired')), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('adRewardIntents').withIndex('by_nonce', (q) => q.eq('nonce', args.nonce)).unique();
    if (!intent || intent.playerId !== player._id) throw new Error('Reklam isteği bulunamadı.');
    const state: 'pending' | 'completed' | 'expired' = intent.completedAt ? 'completed' : intent.expiresAt <= Date.now() ? 'expired' : 'pending';
    return { state, expiresAt: intent.expiresAt };
  },
});

export const cancelRewardIntent = mutation({
  args: { nonce: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('adRewardIntents').withIndex('by_nonce', (q) => q.eq('nonce', args.nonce)).unique();
    if (intent && intent.playerId === player._id && !intent.completedAt) await ctx.db.patch(intent._id, { expiresAt: Date.now() - 1 });
    return null;
  },
});

export const grantSsvReward = internalMutation({
  args: { nonce: v.string(), accountToken: v.string(), providerTransactionId: v.string(), callbackTimestamp: v.number() },
  returns: v.object({ duplicate: v.boolean(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('adRewardTransactions').withIndex('by_provider_transaction', (q) => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (existing) {
      const entitlement = await ctx.db.query('promotionEntitlements').withIndex('by_ad_reward', (q) => q.eq('adRewardId', existing._id)).unique();
      return { duplicate: true, expiresAt: entitlement?.expiresAt ?? existing.verifiedAt };
    }
    const usedByQuiz = await ctx.db.query('carQuizAdRewards').withIndex('by_providerTransactionId', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (usedByQuiz) throw new Error('Reklam işlemi zaten kullanıldı.');
    const usedByChest = await ctx.db.query('tkChestAdDays').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (usedByChest) throw new Error('Reklam işlemi zaten kullanıldı.');
    const usedByWheel = await ctx.db.query('dailyWheelAdIntents').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (usedByWheel) throw new Error('Reklam işlemi zaten kullanıldı.');
    const intent = await ctx.db.query('adRewardIntents').withIndex('by_nonce', (q) => q.eq('nonce', args.nonce)).unique();
    if (!intent) throw new Error('Reklam isteği bulunamadı.');
    if (intent.completedAt) throw new Error('Reklam isteği daha önce tamamlandı.');
    const now = Date.now();
    if (intent.expiresAt < now) throw new Error('Reklam isteğinin süresi doldu.');
    if (Math.abs(now - args.callbackTimestamp) > 15 * 60 * 1000) throw new Error('Reklam doğrulama zamanı geçersiz.');
    const player = await ctx.db.get(intent.playerId);
    if (!player || player.iapAccountToken !== args.accountToken) throw new Error('Reklam hesabı eşleşmiyor.');
    const listing = await assertOwnedActiveListing(ctx, player._id, intent.listingGameId);
    const dailyLimit = await dailyRewardLimit(ctx, player._id, intent.dayKey);
    const rewards = await ctx.db.query('adRewardTransactions').withIndex('by_player_and_day', (q) => q.eq('playerId', player._id).eq('dayKey', intent.dayKey)).take(dailyLimit + 1);
    if (rewards.length >= dailyLimit) throw new Error('Günlük reklam sınırı doldu.');
    const expiresAt = extendedPromotionExpiry(now, listing.featuredUntil);
    const rewardId = await ctx.db.insert('adRewardTransactions', { playerId: player._id, intentId: intent._id, providerTransactionId: args.providerTransactionId, dayKey: intent.dayKey, verifiedAt: now });
    await ctx.db.insert('promotionEntitlements', { playerId: player._id, source: 'rewarded_ad', durationHours: PROMOTION_DURATION_HOURS, status: 'used', adRewardId: rewardId, listingGameId: listing.gameId, createdAt: now, usedAt: now, expiresAt, balanceCounted: true });
    await ctx.db.insert('promotions', { playerId: player._id, listingGameId: listing.gameId, dayKey: intent.dayKey, expiresAt, createdAt: now });
    await ctx.db.patch(intent._id, { completedAt: now });
    await ctx.db.patch(listing._id, { featuredUntil: expiresAt });
    return { duplicate: false, expiresAt };
  },
});

export const cleanupExpiredIntents = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number(), hasMore: v.boolean() }),
  handler: async (ctx) => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const expired = await ctx.db.query('adRewardIntents').withIndex('by_expiresAt', (q) => q.lte('expiresAt', cutoff)).take(100);
    for (const intent of expired) await ctx.db.delete(intent._id);
    if (expired.length === 100) await ctx.scheduler.runAfter(0, internal.ads.cleanupExpiredIntents, {});
    return { deleted: expired.length, hasMore: expired.length === 100 };
  },
});

export const usePackageRight = mutation({
  args: { listingGameId: v.string() },
  returns: v.object({ expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await assertOwnedActiveListing(ctx, player._id, args.listingGameId);
    const unlimited = hasUnlimitedPromotions(player);
    const right = unlimited
      ? null
      : await ctx.db.query('promotionEntitlements').withIndex('by_player_and_status', (q) => q.eq('playerId', player._id).eq('status', 'available')).first();
    if (!unlimited && !right) throw new Error('Kullanılabilir öne çıkarma jetonunuz yok.');
    const now = Date.now();
    const expiresAt = extendedPromotionExpiry(now, listing.featuredUntil);
    if (right) {
      await ctx.db.patch(right._id, { status: 'used', listingGameId: listing.gameId, usedAt: now, expiresAt });
      if (right.balanceCounted) await adjustPromotionBalance(ctx, player._id, -1);
    }
    await ctx.db.patch(listing._id, { featuredUntil: expiresAt });
    await ctx.db.insert('promotions', { playerId: player._id, listingGameId: listing.gameId, dayKey: calendarDayKey(now), expiresAt, createdAt: now });
    return { expiresAt };
  },
});

// Device Hub uses a local database which cannot receive Google's public callback.
// Never trust a client flag for this gate: the URL is supplied by the backend.
export const completeLocalTestReward = mutation({
  args: { nonce: v.string() },
  returns: v.object({ duplicate: v.boolean(), expiresAt: v.number() }),
  handler: async (ctx, { nonce }): Promise<{ duplicate: boolean; expiresAt: number }> => {
    const url = new URL(env.CONVEX_CLOUD_URL);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new Error('Test ödülleri yalnızca yerel geliştirme ortamında kullanılabilir.');
    }
    const player = await requirePlayer(ctx);
    const quiz = nonce.startsWith('quiz-') || nonce.startsWith('quiz:');
    const chest = nonce.startsWith('chest-') || nonce.startsWith('chest:');
    const wheel = nonce.startsWith('wheel-');
    const intent = wheel
      ? await ctx.db.query('dailyWheelAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique()
      : chest
      ? await ctx.db.query('tkChestAdDays').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique()
      : quiz
      ? await ctx.db.query('carQuizAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique()
      : await ctx.db.query('adRewardIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (!intent || intent.playerId !== player._id || !player.iapAccountToken) throw new Error('Reklam isteği bulunamadı.');
    return await ctx.runMutation(wheel ? internal.dailyWheel.grantAdSpin : chest ? internal.tkChests.grantAdChest : quiz ? internal.carQuizAds.grant : internal.ads.grantSsvReward, {
      nonce, accountToken: player.iapAccountToken, providerTransactionId: `local-test:${nonce}`, callbackTimestamp: Date.now(),
    });
  },
});
