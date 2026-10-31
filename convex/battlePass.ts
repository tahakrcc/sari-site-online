import { v } from 'convex/values';
import schema from './schema';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requirePlayer, currentPlayer, assertPlayerCanTrade } from './lib/players';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { istanbulDayKey, recordBattlePassActivity } from './lib/battlePass';
import { changeTkBalance } from './lib/weeklyBrandCore';
import { adjustPromotionBalance, insertNotification } from './lib/commonCounters';
import { BP_ACTIVITY_XP, BP_DURATION_MS, BP_LEVELS, BP_REWARDS, bpLevel } from '../shared/battlePass';
import { pickWeightedIndex } from '../shared/tkChests';
import { PROMOTION_DURATION_HOURS } from '../shared/promotionConfig';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { assertChestInventorySpace } from './lib/chestInventory';

export const status = query({
  args: { refreshKey: v.optional(v.number()) },
  returns: v.union(v.null(), v.object({
    seasonId: v.id('battlePassSeasons'), title: v.string(), startsAt: v.number(), endsAt: v.number(),
    active: v.boolean(), xp: v.number(), level: v.number(), checkedInToday: v.boolean(),
    quizCompletedToday: v.boolean(), duelVotedToday: v.boolean(),
    claimedLevels: v.array(v.number()),
  })),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    const season = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).first();
    if (!season || !player) return null;
    const progress = await ctx.db.query('battlePassProgress')
      .withIndex('by_player_season', q => q.eq('playerId', player._id).eq('seasonId', season._id)).unique();
    const claims = await ctx.db.query('battlePassClaims')
      .withIndex('by_player_season_level', q => q.eq('playerId', player._id).eq('seasonId', season._id)).take(BP_LEVELS);
    const dayKey = istanbulDayKey(Date.now());
    const activityToday = async (kind: 'daily_checkin' | 'quiz' | 'duel') => !!await ctx.db.query('battlePassXpEvents')
      .withIndex('by_eventKey', q => q.eq('eventKey', `bp:${season._id}:${player._id}:${kind}:${dayKey}`)).unique();
    const [checkedInToday, quizCompletedToday, duelVotedToday] = await Promise.all([
      activityToday('daily_checkin'), activityToday('quiz'), activityToday('duel'),
    ]);
    return { seasonId: season._id, title: season.title, startsAt: season.startsAt, endsAt: season.endsAt,
      active: Date.now() >= season.startsAt && Date.now() < season.endsAt,
      xp: progress?.xp ?? 0, level: bpLevel(progress?.xp ?? 0), checkedInToday, quizCompletedToday, duelVotedToday,
      claimedLevels: claims.map(row => row.level) };
  },
});

export const chestInventory = query({
  args: {},
  returns: v.array(v.object({ id: v.id('battlePassChestInventory'), tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    configVersion: v.number(), level: v.optional(v.number()), source: v.union(v.literal('shop'), v.literal('battle_pass'), v.literal('rewarded_ad')), grantedAt: v.number() })),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const rows = await ctx.db.query('battlePassChestInventory')
      .withIndex('by_player_openedAt', q => q.eq('playerId', player._id).eq('openedAt', undefined)).order('desc').take(4);
    return rows.map(row => ({ id: row._id, tier: row.tier,
      configVersion: row.configVersion, level: row.level, source: row.source ?? 'battle_pass' as const, grantedAt: row.grantedAt }));
  },
});

export const chestDetail = query({
  args: { inventoryId: v.id('battlePassChestInventory') },
  returns: v.union(v.null(), v.object({
    id: v.id('battlePassChestInventory'), tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    configVersion: v.number(), openedAt: v.union(v.number(), v.null()), level: v.optional(v.number()),
    source: v.union(v.literal('shop'), v.literal('battle_pass'), v.literal('rewarded_ad')),
    entries: v.array(v.object({ catalogId: v.id('vehicleCatalog'), weight: v.number(),
      brand: v.string(), model: v.string(), category: v.string(), model3d: v.string() })),
  })),
  handler: async (ctx, { inventoryId }) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const gift = await ctx.db.get(inventoryId);
    if (!gift || gift.playerId !== player._id) return null;
    const pool = gift.seasonId && gift.tier !== 'prestige' ? await ctx.db.query('battlePassSeasonChests')
      .withIndex('by_season_tier', q => q.eq('seasonId', gift.seasonId!).eq('tier', gift.tier as 'city' | 'garage')).unique() : null;
    const shopEntries = gift.source === 'shop' || gift.source === 'rewarded_ad' ? gift.poolEntries ?? [] : [];
    return { id: gift._id, tier: gift.tier, configVersion: gift.configVersion,
      openedAt: gift.openedAt ?? null, level: gift.level, source: gift.source ?? 'battle_pass' as const,
      entries: (gift.source === 'shop' || gift.source === 'rewarded_ad' ? shopEntries : pool?.entries ?? []).map(row => ({ catalogId: row.catalogId, weight: row.weight,
        brand: row.snapshot.brand, model: row.snapshot.model, category: row.snapshot.category,
        model3d: row.snapshot.model3d })) };
  },
});

export const checkIn = mutation({
  args: {}, returns: v.boolean(),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    const now = Date.now();
    const day = istanbulDayKey(now);
    return recordBattlePassActivity(ctx, player._id, 'daily_checkin', day, BP_ACTIVITY_XP.dailyCheckIn, now);
  },
});

async function grantLevel(ctx: MutationCtx, player: Doc<'players'>, season: Doc<'battlePassSeasons'>, level: number, now: number) {
    const rewards = BP_REWARDS[level - 1].rewards;
    for (const reward of rewards) {
      if (reward.kind === 'cash') {
        const current = await ctx.db.get(player._id);
        if (!current) throw new Error('Oyuncu bulunamadı.');
        await ctx.db.patch(player._id, { balance: current.balance + reward.amount });
      } else if (reward.kind === 'tk') {
        await changeTkBalance(ctx, { playerId: player._id,
          eventKey: `tk:bp:${season._id}:${player._id}:${level}`, kind: 'battle_pass', amount: reward.amount, now });
      } else if (reward.kind === 'promotion') {
        for (let index = 0; index < reward.amount; index++) {
          await ctx.db.insert('promotionEntitlements', { playerId: player._id, source: 'battle_pass',
            durationHours: PROMOTION_DURATION_HOURS, status: 'available', createdAt: now, balanceCounted: true });
        }
        await adjustPromotionBalance(ctx, player._id, reward.amount);
      } else if (reward.kind === 'badge') {
        const current = await ctx.db.get(player._id);
        if (!current) throw new Error('Oyuncu bulunamadı.');
        if (!current.achievements.some(item => item.id === reward.badgeId)) {
          await ctx.db.patch(player._id, { achievements: [...current.achievements, {
            id: reward.badgeId, title: 'Sezon Yolcusu', description: 'Battle Pass 5. seviye ödülü.',
            unlockedAt: new Date(now).toISOString(),
          }] });
        }
      } else if (reward.kind === 'frame') {
        const current = await ctx.db.get(player._id);
        if (!current) throw new Error('Oyuncu bulunamadı.');
        if (!current.unlockedProfileFrames.includes(reward.frameId as typeof current.unlockedProfileFrames[number])) {
          await ctx.db.patch(player._id, { unlockedProfileFrames: [...current.unlockedProfileFrames, reward.frameId] });
        }
      } else if (reward.kind === 'chest') {
        const pool = await ctx.db.query('battlePassSeasonChests')
          .withIndex('by_season_tier', q => q.eq('seasonId', season._id).eq('tier', reward.tier)).unique();
        if (!pool?.entries.length) throw new Error('BP sandık havuzu hazır değil.');
        const selected = pool.entries[pickWeightedIndex(pool.entries.map(entry => entry.weight), Math.random())];
        await ctx.db.insert('battlePassChestInventory', { playerId: player._id, seasonId: season._id,
          level, tier: reward.tier, source: 'battle_pass', configVersion: pool.configVersion, catalogId: selected.catalogId,
          weight: selected.weight, template: selected.template, snapshot: selected.snapshot, grantedAt: now });
      }
    }
    await ctx.db.insert('battlePassClaims', { playerId: player._id, seasonId: season._id, level, claimedAt: now });
    return rewards.some(reward => reward.kind === 'chest');
}

export const claim = mutation({
  args: { level: v.number() }, returns: v.boolean(),
  handler: async (ctx, { level }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    if (!Number.isSafeInteger(level) || level < 1 || level > BP_REWARDS.length) throw new Error('BP seviyesi geçersiz.');
    const now = Date.now();
    const season = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).first();
    if (!season || now < season.startsAt || now >= season.endsAt) throw new Error('Aktif BP sezonu yok.');
    const progress = await ctx.db.query('battlePassProgress')
      .withIndex('by_player_season', q => q.eq('playerId', player._id).eq('seasonId', season._id)).unique();
    if (bpLevel(progress?.xp ?? 0) < level) throw new Error('Bu seviyeye henüz ulaşmadın.');
    const prior = await ctx.db.query('battlePassClaims')
      .withIndex('by_player_season_level', q => q.eq('playerId', player._id).eq('seasonId', season._id).eq('level', level)).unique();
    if (prior) return false;
    if (BP_REWARDS[level - 1].rewards.some(reward => reward.kind === 'chest')) await assertChestInventorySpace(ctx, player._id);
    const hasChest = await grantLevel(ctx, player, season, level, now);
    await insertNotification(ctx, { playerId: player._id, type: 'battle_pass_reward', title: `BP ${level}. seviye ödülü`,
      message: hasChest ? 'Sandığın envanterine eklendi. İstediğinde açabilirsin.' : 'Seviye ödülün hesabına eklendi.',
      read: false, createdAt: now });
    return true;
  },
});

export const claimAll = mutation({
  args: {}, returns: v.number(),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    const now = Date.now();
    const season = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).first();
    if (!season || now < season.startsAt || now >= season.endsAt) throw new Error('Aktif BP sezonu yok.');
    const progress = await ctx.db.query('battlePassProgress')
      .withIndex('by_player_season', q => q.eq('playerId', player._id).eq('seasonId', season._id)).unique();
    const reachedLevel = bpLevel(progress?.xp ?? 0);
    const claims = await ctx.db.query('battlePassClaims')
      .withIndex('by_player_season_level', q => q.eq('playerId', player._id).eq('seasonId', season._id)).take(BP_REWARDS.length);
    const claimed = new Set(claims.map(row => row.level));
    const incomingChests = BP_REWARDS.slice(0, reachedLevel).filter(row => !claimed.has(row.level))
      .reduce((sum, row) => sum + row.rewards.filter(reward => reward.kind === 'chest').length, 0);
    if (incomingChests) await assertChestInventorySpace(ctx, player._id, incomingChests);
    let count = 0;
    let hasChest = false;
    for (let level = 1; level <= reachedLevel; level++) {
      if (claimed.has(level)) continue;
      hasChest = await grantLevel(ctx, player, season, level, now) || hasChest;
      count++;
    }
    if (count > 0) await insertNotification(ctx, { playerId: player._id, type: 'battle_pass_reward',
      title: `${count} BP seviye ödülü alındı`,
      message: hasChest ? 'Ödüllerin hesabına, sandıkların envanterine eklendi.' : 'Ödüllerin hesabına eklendi.',
      read: false, createdAt: now });
    return count;
  },
});

export const adminSeasons = query({
  args: {},
  returns: v.array(schema.doc('battlePassSeasons')),
  handler: async ctx => {
    await requireAdmin(ctx);
    return ctx.db.query('battlePassSeasons').order('desc').take(20);
  },
});

export const saveDraft = mutation({
  args: { key: v.string(), title: v.string() }, returns: v.id('battlePassSeasons'),
  handler: async (ctx, { key, title }) => {
    const admin = await requireAdmin(ctx);
    const cleanKey = key.trim().toLowerCase();
    const cleanTitle = title.trim();
    if (!/^[a-z0-9-]{4,32}$/.test(cleanKey) || cleanTitle.length < 3 || cleanTitle.length > 60) throw new Error('Sezon adı veya anahtarı geçersiz.');
    const existing = await ctx.db.query('battlePassSeasons').withIndex('by_key', q => q.eq('key', cleanKey)).unique();
    if (existing && existing.status !== 'draft') throw new Error('Başlamış sezon değiştirilemez.');
    if (existing) { await ctx.db.patch(existing._id, { title: cleanTitle, updatedAt: Date.now(), updatedBy: admin._id }); return existing._id; }
    return ctx.db.insert('battlePassSeasons', { key: cleanKey, title: cleanTitle, status: 'draft',
      startsAt: 0, endsAt: 0, updatedAt: Date.now(), updatedBy: admin._id });
  },
});

export const launch = mutation({
  args: { seasonId: v.id('battlePassSeasons') }, returns: v.number(),
  handler: async (ctx, { seasonId }) => {
    const admin = await requireAdmin(ctx);
    const season = await ctx.db.get(seasonId);
    if (!season || season.status !== 'draft') throw new Error('Yayımlanacak taslak sezon bulunamadı.');
    const now = Date.now();
    const active = await ctx.db.query('battlePassSeasons').withIndex('by_status', q => q.eq('status', 'active')).take(2);
    if (active.some(row => row.endsAt > now)) throw new Error('Mevcut sezon bitmeden yenisi başlatılamaz.');
    const pools = [];
    for (const tier of ['city', 'garage'] as const) {
      const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', tier)).unique();
      const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', tier)).take(41);
      if (!config?.published || !entries.length || entries.length > 40 || entries.reduce((sum, item) => sum + item.weight, 0) !== 10_000
        || entries.some(item => !item.template || !item.snapshot)) throw new Error(`${tier} sandığının yayımlanmış ödül havuzu hazır değil.`);
      pools.push({ tier, configVersion: config.version, entries: entries.map(item => ({ catalogId: item.catalogId,
        weight: item.weight, template: item.template!, snapshot: item.snapshot! })) });
    }
    for (const row of active) await ctx.db.patch(row._id, { status: 'ended', updatedAt: now, updatedBy: admin._id });
    for (const pool of pools) await ctx.db.insert('battlePassSeasonChests', { seasonId, ...pool });
    await ctx.db.patch(seasonId, { status: 'active', startsAt: now, endsAt: now + BP_DURATION_MS, updatedAt: now, updatedBy: admin._id });
    await recordAdminAction(ctx, admin, { action: 'launch_battle_pass', detail: season.key });
    return now + BP_DURATION_MS;
  },
});
