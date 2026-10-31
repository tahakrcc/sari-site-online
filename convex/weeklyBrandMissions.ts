import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import { calendarWeekWindow } from './lib/calendar';
import { currentPlayer, requirePlayer } from './lib/players';
import { brandRewardClaimed, changeTkBalance, ensureBrandPlayer, ensureBrandWeek, playerMissionBrands, recordWeeklyBrandPurchase, settleExpiredBrandWeeks, targetFor, tierForPlayerWeek, tkFeatureEnabled, TK_REWARDS, weekBrandChanges } from './lib/weeklyBrandCore';
import { TK_TOKENS_PER_SEAL } from '../shared/tkSealExchange';

export const exchangeSeal = mutation({
  args: { count: v.number() },
  returns: v.object({ balance: v.number(), seals: v.number(), tokens: v.number() }),
  handler: async (ctx, { count }) => {
    const player = await requirePlayer(ctx);
    const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Geçerli bir mühür sayısı gir.');
    if (!wallet || wallet.seals < count) throw new Error('Yeterli mühür bulunamadı.');
    if (!Number.isSafeInteger(wallet.seals) || !Number.isSafeInteger(wallet.balance)) throw new Error('Jeton cüzdanı geçersiz.');
    const tokens = count * TK_TOKENS_PER_SEAL;
    if (!Number.isSafeInteger(tokens)) throw new Error('Mühür sayısı çok yüksek.');
    const now = Date.now();
    const balance = await changeTkBalance(ctx, {
      playerId: player._id, eventKey: `tk:seal_exchange:${player._id}:${crypto.randomUUID()}`,
      kind: 'seal_exchange', amount: tokens, now,
    });
    if (balance === null) throw new Error('Mühür dönüşümü tekrarlandı.');
    const seals = wallet.seals - count;
    await ctx.db.patch(wallet._id, { seals, updatedAt: now });
    return { balance, seals, tokens };
  },
});

export const ensureCurrentWeek = mutation({
  args: {},
  returns: v.object({ available: v.boolean(), retroTokens: v.number() }),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    if (!await tkFeatureEnabled(ctx)) return { available: false, retroTokens: 0 };
    const now = Date.now();
    const { weekKey, start } = calendarWeekWindow(now);
    const week = await ensureBrandWeek(ctx, now);
    if (week) await ensureBrandPlayer(ctx, player._id, week, start, now);
    // Older admin purchases were recorded as transactions but skipped by the
    // mission hook. Recover only this account's current-week transactions;
    // recordWeeklyBrandPurchase is idempotent per vehicle and week.
    if (week && player.role !== 'player') {
      const purchases = await ctx.db.query('transactions')
        .withIndex('by_buyer_completedAt', q => q.eq('buyerId', player._id).gte('completedAt', start))
        .order('desc').take(100);
      for (const transaction of purchases) {
        const vehicle = await ctx.db.query('vehicles')
          .withIndex('by_gameId', q => q.eq('gameId', transaction.vehicleGameId)).unique();
        await recordWeeklyBrandPurchase(ctx, {
          transactionId: transaction._id,
          buyerId: transaction.buyerId,
          buyerType: transaction.buyerType,
          sellerType: transaction.sellerType,
          vehicleGameId: transaction.vehicleGameId,
          brand: transaction.vehicleBrand ?? vehicle?.brand,
          rarity: vehicle?.rarity,
          source: transaction.source,
          completedAt: transaction.completedAt,
        });
      }
    }
    const retroTokens = await settleExpiredBrandWeeks(ctx, player._id, weekKey, now);
    return { available: !!week, retroTokens };
  },
});

export const status = query({
  args: { refreshKey: v.number() },
  returns: v.union(v.null(), v.object({
    weekKey: v.number(),
    endsAt: v.number(),
    enabled: v.boolean(),
    available: v.boolean(),
    tier: v.string(),
    balance: v.number(),
    seals: v.number(),
    bonusClaimed: v.boolean(),
    missions: v.array(v.object({
      brand: v.string(), target: v.number(), progress: v.number(),
      reward: v.number(), claimed: v.boolean(),
    })),
  })),
  handler: async (ctx, { refreshKey }) => {
    void refreshKey;
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const { weekKey, start, end } = calendarWeekWindow(Date.now());
    const [week, progressRow, wallet, enabled, changes] = await Promise.all([
      ctx.db.query('weeklyBrandWeeks').withIndex('by_weekKey', q => q.eq('weekKey', weekKey)).unique(),
      ctx.db.query('weeklyBrandPlayers').withIndex('by_player_week', q => q.eq('playerId', player._id).eq('weekKey', weekKey)).unique(),
      ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique(),
      tkFeatureEnabled(ctx),
      weekBrandChanges(ctx, weekKey),
    ]);
    const tier = progressRow?.tier ?? await tierForPlayerWeek(ctx, player._id, start);
    const missions = await Promise.all((week ? playerMissionBrands(week, progressRow) : []).map(async (brand, index) => {
      const target = targetFor(week!, tier, index, progressRow);
      const purchases = await ctx.db.query('weeklyBrandPurchases')
        .withIndex('by_player_week_brand', q => q.eq('playerId', player._id).eq('weekKey', weekKey).eq('brand', brand))
        .take(target);
      return { brand, target, progress: purchases.length, reward: TK_REWARDS[tier],
        claimed: progressRow ? brandRewardClaimed(progressRow.claimedBrands, brand, changes) : false };
    }));
    return { weekKey, endsAt: end, enabled, available: enabled && !!week, tier, balance: wallet?.balance ?? 0, seals: wallet?.seals ?? 0,
      bonusClaimed: progressRow?.bonusClaimed ?? false, missions };
  },
});

export const claim = mutation({
  args: { brand: v.string() },
  returns: v.object({ tokens: v.number(), bonus: v.number(), seal: v.boolean() }),
  handler: async (ctx, { brand }) => {
    const player = await requirePlayer(ctx);
    if (!await tkFeatureEnabled(ctx)) throw new Error('Marka avı şu anda kapalı.');
    const now = Date.now();
    const { weekKey, start } = calendarWeekWindow(now);
    const week = await ensureBrandWeek(ctx, now);
    if (!week) throw new Error('Bu hafta için marka görevi bulunamadı.');
    const row = await ensureBrandPlayer(ctx, player._id, week, start, now);
    const brands = playerMissionBrands(week, row);
    const index = brands.indexOf(brand);
    if (index < 0) throw new Error('Bu marka senin bu haftaki görevinde yok.');
    const changes = await weekBrandChanges(ctx, weekKey);
    if (brandRewardClaimed(row.claimedBrands, brand, changes)) throw new Error('Bu ödül zaten alındı.');
    const target = targetFor(week, row.tier, index, row);
    const purchases = await ctx.db.query('weeklyBrandPurchases')
      .withIndex('by_player_week_brand', q => q.eq('playerId', player._id).eq('weekKey', weekKey).eq('brand', brand))
      .take(target);
    if (purchases.length < target) throw new Error('Görev henüz tamamlanmadı.');
    const tokens = TK_REWARDS[row.tier];
    const credited = await changeTkBalance(ctx, { playerId: player._id, eventKey: `tk:mission:${player._id}:${weekKey}:${brand}`,
      kind: 'mission', amount: tokens, now });
    if (credited === null) throw new Error('Bu ödül zaten alındı.');
    const claimedBrands = [...row.claimedBrands, brand];
    const currentClaimCount = brands.filter(currentBrand => brandRewardClaimed(claimedBrands, currentBrand, changes)).length;
    const seal = !row.bonusClaimed && currentClaimCount >= 3;
    const bonus = seal ? tokens : 0;
    if (seal) await changeTkBalance(ctx, { playerId: player._id, eventKey: `tk:bonus:${player._id}:${weekKey}`,
      kind: 'weekly_bonus', amount: bonus, addSeal: true, now });
    await ctx.db.patch(row._id, { claimedBrands, bonusClaimed: row.bonusClaimed || seal, updatedAt: now });
    return { tokens, bonus, seal };
  },
});
