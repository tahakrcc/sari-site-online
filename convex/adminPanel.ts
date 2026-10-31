import { internalMutation, mutation } from './functions';
import { readSystemMetrics, readDailyMetrics } from './lib/shardedMetrics';
import { getSystemStats as readSystemStats } from './lib/systemStats';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { internalAction, query, QueryCtx } from './_generated/server';
import { invalidateSessions } from '@convex-dev/auth/server';
import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import { requireAdmin, requireOwner, recordAdminAction } from './lib/admin';
import { setListingStatus } from "./lib/aggregations";
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel, xpRequiredForLevel, MAX_PLAYER_LEVEL } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { unlockedAvatarsForLevel, mergeAvatarUnlocks } from '../lib/avatarProgression';
import { applyXpAndPatch } from './lib/playerXp';
import { rejectActiveOffers } from './lib/listingLifecycle';
import type { MutationCtx } from './_generated/server';
import { insertTransactionWithMetrics, metricsDayKey, patchPlayerWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { enqueuePlayerModerationJob } from './lib/playerModerationJobs';
import { enqueueListingReportCleanup } from './lib/listingReportCleanup';
import { insertNotification } from './lib/commonCounters';
import { systemBuyoutPrice } from '../shared/systemBuyout';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const SCAN_LIMIT = 500;

const adminOverviewValidator = v.union(v.null(), v.object({
  players: v.object({ total: v.number(), admins: v.number(), galleries: v.number(), newToday: v.number() }),
  economy: v.object({
    moneySupply: v.number(), averageBalance: v.number(),
    richest: v.array(v.object({ id: v.id('players'), name: v.string(), balance: v.number() })),
  }),
  market: v.object({ activeListings: v.number(), systemListings: v.number(), vehicles: v.number(), playerOwnedVehicles: v.number() }),
  activity: v.object({ transactionsTotal: v.number(), transactions24h: v.number(), volume24h: v.number(), openReports: v.number() }),
  store: v.object({ purchases24h: v.number(), coins24h: v.number(), refunds24h: v.number(), finalizationFailed: v.number() }),
  scanLimit: v.number(),
}));
const adminPlayerRowValidator = v.object({
  id: v.id('players'), displayName: v.string(), username: v.string(), city: v.string(), role: v.union(v.literal('owner'), v.literal('admin'), v.literal('player')),
  balance: v.number(), level: v.number(), levelTitle: v.string(), xp: v.number(), galleryName: v.optional(v.string()),
  saleCount: v.number(), purchaseCount: v.number(), createdAt: v.number(), bannedUntil: v.optional(v.number()), banReason: v.optional(v.string()), banPermanent: v.optional(v.boolean()),
});
const auditRowValidator = v.object({
  id: v.id('adminActions'), action: v.string(), adminName: v.string(), targetName: v.optional(v.string()),
  amount: v.optional(v.number()), detail: v.optional(v.string()), note: v.optional(v.string()), createdAt: v.number(),
});

const playerDetailValidator = v.union(v.null(), v.object({
  account: v.object({
    id: v.id('players'), displayName: v.string(), username: v.string(), city: v.string(),
    role: v.union(v.literal('owner'), v.literal('admin'), v.literal('player')),
    status: v.union(v.literal('active'), v.literal('deletion_pending'), v.literal('deleted')),
    createdAt: v.number(), locale: v.union(v.literal('tr'), v.literal('en')),
    bannedUntil: v.optional(v.number()), banReason: v.optional(v.string()), banPermanent: v.optional(v.boolean()),
  }),
  wallet: v.object({ balance: v.number(), available: v.number() }),
  progress: v.object({ level: v.number(), levelTitle: v.string(), xp: v.number(), nextLevelXp: v.number(), achievements: v.number(), maxLevel: v.number() }),
  stats: v.object({
    purchaseCount: v.number(), saleCount: v.number(), successfulSaleCount: v.number(), totalTradeVolume: v.number(),
    totalProfit: v.number(), followerCount: v.number(), rating: v.number(), reviewCount: v.number(),
  }),
  gallery: v.union(v.null(), v.object({ name: v.string(), slug: v.string() })),
  inventory: v.array(v.object({
    id: v.string(), brand: v.string(), model: v.string(), trim: v.string(), year: v.number(), color: v.string(),
    rarity: v.string(), marketValue: v.number(), category: v.optional(v.string()), categoryLabel: v.optional(v.string()), photoUrls: v.array(v.string()),
  })),
  listings: v.array(v.object({ id: v.string(), title: v.string(), price: v.number() })),
  recentTransactions: v.array(v.object({
    id: v.id('transactions'), vehicleGameId: v.string(), price: v.number(), role: v.union(v.literal('buyer'), v.literal('seller')),
    counterparty: v.string(), source: v.union(v.literal('listing'), v.literal('offer'), v.literal('direct'), v.literal('consignment'), v.literal('scrap'), v.literal('quick_sale'), v.literal('trade'), v.literal('admin_grant'), v.literal('auction'), v.literal('brokerage')), completedAt: v.number(),
  })),
  storePurchases: v.array(v.object({
    id: v.id('storePurchases'), platform: v.union(v.literal('ios'), v.literal('android')), productId: v.string(),
    coins: v.number(), bonusPromotionCount: v.number(), status: v.union(v.literal('granted'), v.literal('refunded')),
    environment: v.optional(v.string()), verifiedAt: v.number(), refundedAt: v.optional(v.number()),
    finalizationStatus: v.optional(v.union(v.literal('not_required'), v.literal('pending'), v.literal('completed'), v.literal('failed'))),
  })),
  adminHistory: v.array(v.object({
    id: v.id('adminActions'), action: v.string(), amount: v.optional(v.number()), detail: v.optional(v.string()), adminName: v.string(),
    note: v.optional(v.string()), createdAt: v.number(),
  })),
}));

// Yetkisiz erişimde sorguların hata atmak yerine null dönmesi, istemcide
// "yetkiniz yok" ekranını sade tutar.
async function currentAdmin(ctx: QueryCtx): Promise<Doc<'players'> | null> {
  try {
    return await requireAdmin(ctx);
  } catch {
    return null;
  }
}

// Ekonomiye yapılan her müdahaleyi denetim günlüğüne yazar.
const logAction = recordAdminAction;

// ————————————————————————— Sorgular —————————————————————————

// Panel ana ekranı: oyunun genel sağlık göstergeleri.
export const overview = query({
  // refreshKey: admin panosunun saat-tazeleme anahtarı (24s pencere reaktifliği). Handler yok sayar.
  args: { refreshKey: v.optional(v.number()) },
  returns: adminOverviewValidator,
  handler: async (ctx) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;

    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const metrics = await readSystemMetrics(ctx);
    const metricsReady = Boolean(metrics?.backfilledAt);

    // Hazır yol: hiçbir tam tarama yok. Toplamlar systemMetrics'ten, "bugün"
    // rakamları eski günlük başlangıç + parçalı sayaçlardan, en zenginler by_balance indeksinden,
    // başarısız tamamlamalar sınırlı (100+) indeks okumasından gelir.
    if (metricsReady) {
      const todayKey = metricsDayKey(now);
      const [today, richestRows, failedFinalizations] = await Promise.all([
        readDailyMetrics(ctx, todayKey),
        ctx.db.query('players').withIndex('by_balance').order('desc').take(5),
        ctx.db.query('storePurchases').withIndex('by_serverFinalizationStatus', (q) => q.eq('serverFinalizationStatus', 'failed')).take(101),
      ]);
      const totalPlayers = metrics!.totalPlayers;
      return {
        players: {
          total: totalPlayers,
          admins: metrics!.totalAdmins,
          galleries: metrics!.totalGalleries,
          newToday: today?.newPlayerCount ?? 0,
        },
        economy: {
          moneySupply: metrics!.moneySupply,
          averageBalance: totalPlayers ? Math.round(metrics!.moneySupply / totalPlayers) : 0,
          richest: richestRows.map((p) => ({ id: p._id, name: p.displayName, balance: p.balance })),
        },
        market: {
          activeListings: metrics!.activeListings,
          systemListings: metrics!.systemListings,
          vehicles: metrics!.totalVehicles,
          playerOwnedVehicles: metrics!.playerOwnedVehicles,
        },
        activity: {
          transactionsTotal: metrics!.transactionsTotal,
          transactions24h: today?.transactionCount ?? 0,
          volume24h: today?.transactionVolume ?? 0,
          openReports: metrics!.openReports,
        },
        store: {
          purchases24h: today?.storePurchaseCount ?? 0,
          coins24h: today?.storeCoinsGranted ?? 0,
          refunds24h: today?.storeRefundCount ?? 0,
          finalizationFailed: failedFinalizations.length,
        },
        scanLimit: SCAN_LIMIT,
      };
    }

    // Yedek yol (backfill tamamlanmadan): sınırlı tarama; sayılar "hazırlanıyor"
    // niteliğinde yaklaşık değerlerdir.
    const [players, transactions, storePurchases, legacyListings, legacyVehicles, legacyOpenReports] = await Promise.all([
      ctx.db.query('players').take(SCAN_LIMIT),
      ctx.db.query('transactions').withIndex('by_completedAt').order('desc').take(SCAN_LIMIT),
      ctx.db.query('storePurchases').withIndex('by_verifiedAt').order('desc').take(SCAN_LIMIT),
      ctx.db.query('listings').withIndex('by_status', (q) => q.eq('status', 'active')).take(SCAN_LIMIT),
      ctx.db.query('vehicles').take(SCAN_LIMIT),
      ctx.db.query('reports').withIndex('by_status', (q) => q.eq('status', 'open')).take(SCAN_LIMIT),
    ]);
    const recentTx = transactions.filter((t) => t.completedAt >= dayAgo);
    const moneySupply = players.reduce((sum, p) => sum + p.balance, 0);

    return {
      players: {
        total: players.length,
        admins: players.filter((p) => p.role !== 'player').length,
        galleries: players.filter((p) => p.gallery).length,
        newToday: players.filter((p) => p.createdAt >= dayAgo).length,
      },
      economy: {
        moneySupply,
        averageBalance: players.length ? Math.round(moneySupply / players.length) : 0,
        richest: [...players].sort((a, b) => b.balance - a.balance).slice(0, 5)
          .map((p) => ({ id: p._id, name: p.displayName, balance: p.balance })),
      },
      market: {
        activeListings: legacyListings.length,
        systemListings: legacyListings.filter((l) => l.sellerType === 'system').length,
        vehicles: legacyVehicles.length,
        playerOwnedVehicles: legacyVehicles.filter((v0) => v0.ownerType === 'player').length,
      },
      activity: {
        transactionsTotal: transactions.length,
        transactions24h: recentTx.length,
        volume24h: recentTx.reduce((sum, t) => sum + t.price, 0),
        openReports: legacyOpenReports.length,
      },
      store: {
        purchases24h: storePurchases.filter((purchase) => purchase.verifiedAt >= dayAgo && purchase.status === 'granted').length,
        coins24h: storePurchases.filter((purchase) => purchase.verifiedAt >= dayAgo && purchase.status === 'granted').reduce((sum, purchase) => sum + purchase.coins, 0),
        refunds24h: storePurchases.filter((purchase) => (purchase.refundedAt ?? 0) >= dayAgo).length,
        finalizationFailed: storePurchases.filter((purchase) => purchase.serverFinalizationStatus === 'failed').length,
      },
      scanLimit: SCAN_LIMIT,
    };
  },
});

// Oyuncu listesi ilk 500 hesabı taramak yerine gerçek cursor ile ilerler.
// Serbest metin, yüklenen sayfanın içinde uygulanır; eşleşme bulunmayan bir
// sayfada istemci sonraki sayfayı yükleyerek veri kümesinin tamamına ulaşabilir.
export const playersPaged = query({
  args: { search: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(adminPlayerRowValidator),
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return { page: [], isDone: true, continueCursor: '' };
    const term = args.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const result = await ctx.db.query('players').order('desc').paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page
        .filter((player) => !term || `${player.displayName} ${player.username} ${player.city} ${player.gallery?.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(term))
        .map((p) => ({
        id: p._id,
        displayName: p.displayName,
        username: p.username,
        city: p.city,
        role: p.role,
        balance: p.balance,
        level: p.level,
        levelTitle: p.levelTitle,
        xp: p.xp,
        galleryName: p.gallery?.name,
        saleCount: p.saleCount,
        purchaseCount: p.purchaseCount,
        createdAt: p.createdAt,
        bannedUntil: p.bannedUntil,
        banReason: p.banReason,
        banPermanent: p.banPermanent,
        })),
    };
  },
});

// 1.0.2 mobil admin ekranı için bounded uyumluluk sorgusu. Yetki modeli
// değişmez: geçerli ikinci-kod oturumu olmayan istemci `null` alır.
export const players = query({
  args: { search: v.optional(v.string()) },
  returns: v.union(v.null(), v.array(adminPlayerRowValidator)),
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const term = args.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const rows = await ctx.db.query('players').order('desc').take(SCAN_LIMIT);
    return rows
      .filter((player) => !term || `${player.displayName} ${player.username} ${player.city} ${player.gallery?.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(term))
      .sort((left, right) => right.balance - left.balance)
      .slice(0, 200)
      .map((player) => ({
        id: player._id,
        displayName: player.displayName,
        username: player.username,
        city: player.city,
        role: player.role,
        balance: player.balance,
        level: player.level,
        levelTitle: player.levelTitle,
        xp: player.xp,
        galleryName: player.gallery?.name,
        saleCount: player.saleCount,
        purchaseCount: player.purchaseCount,
        createdAt: player.createdAt,
        bannedUntil: player.bannedUntil,
        banReason: player.banReason,
        banPermanent: player.banPermanent,
      }));
  },
});

// Tek oyuncunun tam dökümü: hesap, istatistik, envanter, ilanlar, son işlemler.
export const playerDetail = query({
  args: { playerId: v.id('players') },
  returns: playerDetailValidator,
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const player = await ctx.db.get(args.playerId);
    if (!player) return null;

    return {
      account: {
        id: player._id,
        displayName: player.displayName,
        username: player.username,
        city: player.city,
        role: player.role,
        status: player.accountStatus ?? (player.deletionRequestedAt ? 'deletion_pending' : 'active'),
        createdAt: player.createdAt,
        locale: player.locale ?? 'tr',
        bannedUntil: player.bannedUntil,
        banReason: player.banReason,
        banPermanent: player.banPermanent,
      },
      wallet: {
        balance: player.balance,
        available: player.balance,
      },
      progress: {
        level: player.level,
        levelTitle: player.levelTitle,
        xp: player.xp,
        nextLevelXp: nextLevelXpFor(player.level),
        achievements: player.achievements.length,
        maxLevel: MAX_PLAYER_LEVEL,
      },
      stats: {
        purchaseCount: player.purchaseCount,
        saleCount: player.saleCount,
        successfulSaleCount: player.successfulSaleCount,
        totalTradeVolume: player.totalTradeVolume,
        totalProfit: player.totalProfit,
        followerCount: player.followerCount,
        rating: player.reputationRating,
        reviewCount: player.reputationReviewCount,
      },
      gallery: player.gallery ? { name: player.gallery.name, slug: player.gallery.slug } : null,
      // Büyük alt koleksiyonlar adminOperations içindeki sayfalı sorgulardan gelir.
      inventory: [],
      listings: [],
      recentTransactions: [],
      storePurchases: [],
      adminHistory: [],
    };
  },
});

// Denetim günlüğü (en yeni önce).
export const auditLogPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(auditRowValidator),
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('adminActions').withIndex('by_created').order('desc').paginate(args.paginationOpts);
    return { ...result, page: result.page.map((a) => ({
      id: a._id,
      action: a.action,
      adminName: a.adminName,
      targetName: a.targetName,
      amount: a.amount,
      detail: a.detail,
      note: a.note,
      createdAt: a.createdAt,
    })) };
  },
});

export const auditLog = query({
  args: {},
  returns: v.union(v.null(), v.array(auditRowValidator)),
  handler: async (ctx) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const actions = await ctx.db.query('adminActions').withIndex('by_created').order('desc').take(200);
    return actions.map((action) => ({
      id: action._id,
      action: action.action,
      adminName: action.adminName,
      targetName: action.targetName,
      amount: action.amount,
      detail: action.detail,
      note: action.note,
      createdAt: action.createdAt,
    }));
  },
});

// ————————————————————————— Müdahaleler —————————————————————————

// Oyuncuya nakit ekler veya keser (negatif değer kesinti). Bakiye eksiye düşmez.
export const grantCash = mutation({
  args: { playerId: v.id('players'), amount: v.number(), note: v.optional(v.string()) },
  returns: v.object({ applied: v.number(), balance: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isFinite(args.amount) || args.amount === 0) throw new Error('Geçerli bir tutar girin.');
    if (Math.abs(args.amount) > 1_000_000_000) throw new Error('Tek seferde en fazla 1 milyar ₺ işlenebilir.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const nextBalance = Math.max(0, target.balance + args.amount);
    const applied = nextBalance - target.balance;
    await patchPlayerWithMetrics(ctx, target, { balance: nextBalance });
    await logAction(ctx, admin, { action: 'grant_cash', target, amount: applied, note: args.note });
    await insertNotification(ctx, {
      playerId: target._id,
      type: 'admin_balance',
      title: applied >= 0 ? 'Hesabına bakiye tanımlandı' : 'Hesabından bakiye düşüldü',
      message: `${applied >= 0 ? '+' : ''}${fmt(applied)} ₺ ${applied >= 0 ? 'eklendi' : 'düşüldü'}.${args.note ? ` Not: ${args.note}` : ''}`,
      read: false,
      createdAt: Date.now(),
    });
    return { applied, balance: nextBalance };
  },
});

// XP hediye eder (seviye/çerçeve/avatar otomatik güncellenir).
export const grantXp = mutation({
  args: { playerId: v.id('players'), amount: v.number(), note: v.optional(v.string()) },
  returns: v.object({ level: v.number(), xp: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isFinite(args.amount) || args.amount <= 0) throw new Error('XP tutarı sıfırdan büyük olmalıdır.');
    if (args.amount > 10_000_000) throw new Error('Tek seferde en fazla 10.000.000 XP verilebilir.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const xpRes = await applyXpAndPatch(ctx, target, [{ reason: 'achievement', label: 'Yönetici XP hediyesi', amount: args.amount }]);
    await logAction(ctx, admin, { action: 'grant_xp', target, amount: args.amount, note: args.note });
    await insertNotification(ctx, {
      playerId: target._id,
      type: 'admin_xp',
      title: 'XP hediyesi',
      message: `+${fmt(args.amount)} XP hesabına eklendi. Seviye ${xpRes.level}.${args.note ? ` Not: ${args.note}` : ''}`,
      read: false,
      createdAt: Date.now(),
    });
    await checkAchievements(ctx, target._id);
    return { level: xpRes.level, xp: xpRes.xp };
  },
});

// Kalıcı silme yalnızca hesap sahibince başlatılır. İşlem mevcut, güvenli ve
// parça parça çalışan anonimleştirme hattını kullanır.
export const deletePlayer = mutation({
  args: { playerId: v.id('players'), reason: v.string() },
  returns: v.object({ queued: v.boolean() }),
  handler: async (ctx, args) => {
    const owner = await requireOwner(ctx);
    const reason = args.reason.trim().slice(0, 200);
    if (reason.length < 3) throw new Error('Silme nedeni en az 3 karakter olmalıdır.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    if (target._id === owner._id || target.role === 'owner') throw new Error('Owner hesabı panelden silinemez.');
    if (target.role !== 'player') throw new Error('Önce admin yetkisini kaldırın.');
    const existing = await ctx.db.query('accountDeletionJobs').withIndex('by_user', (q) => q.eq('userId', target.userId)).order('desc').first();
    if (existing && existing.status !== 'completed') throw new Error('Bu hesap için silme işlemi zaten sürüyor.');

    const now = Date.now();
    const tombstoneId = `deleted:${crypto.randomUUID()}`;
    await logAction(ctx, owner, { action: 'delete_player', target, detail: 'Kalıcı hesap silme sıraya alındı', note: reason });
    const moderationOperationToken = crypto.randomUUID();
    await ctx.db.patch(target._id, {
      deletionRequestedAt: now,
      deletionDeadlineAt: now,
      accountStatus: 'deletion_pending',
      accountLifecycleToken: undefined,
      moderationOperationToken,
      pushTokens: undefined,
    });
    await ctx.db.insert('accountLifecycleEvents', { playerId: target._id, action: 'deletion_requested', occurredAt: now, deadlineAt: now });
    const moderationJobId = await enqueuePlayerModerationJob(ctx, {
      playerId: target._id,
      kind: 'delete',
      operationToken: moderationOperationToken,
    });
    const jobId = await ctx.db.insert('accountDeletionJobs', {
      userId: target.userId,
      playerId: target._id,
      moderationJobId,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
      tombstoneId,
    });
    await ctx.db.insert('accountDeletionTombstones', { tombstoneId, deletedAt: now, transactionsPreserved: false, messagesAnonymized: false, vehiclesArchived: false });
    await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId });
    return { queued: true };
  },
});

// Oyuncuyu doğrudan bir seviyeye taşır (XP o seviyenin eşiğine ayarlanır).
export const setLevel = mutation({
  args: { playerId: v.id('players'), level: v.number(), note: v.optional(v.string()) },
  returns: v.object({ level: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const level = Math.floor(args.level);
    if (!Number.isFinite(level) || level < 1 || level > MAX_PLAYER_LEVEL) {
      throw new Error(`Seviye 1 ile ${MAX_PLAYER_LEVEL} arasında olmalıdır.`);
    }
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const xp = xpRequiredForLevel(level);
    const frames = unlockedFramesForLevel(level, target.role, Boolean(target.gallery));
    await ctx.db.patch(target._id, {
      xp,
      level: levelFromXp(xp),
      levelTitle: levelTitleFor(level),
      unlockedProfileFrames: frames,
      profileFrame: frames.includes(target.profileFrame) ? target.profileFrame : frames[frames.length - 1] ?? 'standard',
      unlockedAvatarStyles: mergeAvatarUnlocks(target.unlockedAvatarStyles ?? ['driver'], unlockedAvatarsForLevel(level)),
    });
    await logAction(ctx, admin, { action: 'set_level', target, amount: level, note: args.note });
    await insertNotification(ctx, {
      playerId: target._id,
      type: 'level_up',
      title: `Seviyen ${level} olarak ayarlandı`,
      message: `Yönetici tarafından seviyen ${level} (${levelTitleFor(level)}) yapıldı.${args.note ? ` Not: ${args.note}` : ''}`,
      read: false,
      createdAt: Date.now(),
    });
    await checkAchievements(ctx, target._id);
    return { level };
  },
});

// Hediye edilebilecek araçlar: sistem havuzunda olanlar (arama destekli).
export const grantableVehicles = query({
  args: { search: v.optional(v.string()) },
  returns: v.union(v.null(), v.array(v.object({
    id: v.string(), brand: v.string(), model: v.string(), trim: v.string(), year: v.number(),
    color: v.string(), rarity: v.string(), marketValue: v.number(), category: v.optional(v.string()),
  }))),
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const term = args.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const vehicles = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', 'system-market')).take(SCAN_LIMIT);
    return vehicles
      .filter((v0) => !term || `${v0.brand} ${v0.model} ${v0.trim} ${v0.gameId}`.toLocaleLowerCase('tr-TR').includes(term))
      .slice(0, 100)
      .map((v0) => ({
        id: v0.gameId,
        brand: v0.brand,
        model: v0.model,
        trim: v0.trim,
        year: v0.year,
        color: v0.color,
        rarity: v0.rarity,
        marketValue: v0.marketValue,
        category: v0.category,
      }));
  },
});

// Tüm oyunculara duyuru gönderir; istenirse yanında nakit/XP hediyesi de tanımlar.
export const broadcast = mutation({
  args: {
    title: v.string(),
    message: v.string(),
    cash: v.optional(v.number()),
    xp: v.optional(v.number()),
  },
  returns: v.object({ reached: v.number(), queued: v.boolean(), cash: v.number(), xp: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const title = args.title.trim().slice(0, 80);
    const message = args.message.trim().slice(0, 300);
    if (title.length < 3 || message.length < 3) throw new Error('Başlık ve mesaj en az 3 karakter olmalıdır.');
    const cash = Math.max(0, Math.floor(args.cash ?? 0));
    const xp = Math.max(0, Math.floor(args.xp ?? 0));
    if (cash > 100_000_000 || xp > 1_000_000) throw new Error('Toplu hediye üst sınırını aştınız.');

    await ctx.scheduler.runAfter(0, internal.adminPanel.broadcastBatch, {
      adminId: admin._id,
      title,
      message,
      cash,
      xp,
    });
    await logAction(ctx, admin, {
      action: 'broadcast',
      amount: cash,
      detail: `Tüm oyunculara sıraya alındı · ${xp} XP`,
      note: title,
    });
    return { reached: 0, queued: true, cash, xp };
  },
});

export const broadcastBatch = internalMutation({
  args: {
    adminId: v.id('players'),
    title: v.string(),
    message: v.string(),
    cash: v.number(),
    xp: v.number(),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ processed: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('players').paginate({
      cursor: args.cursor ?? null,
      numItems: 100,
    });
    const now = Date.now();
    for (const target of page.page) {
      const { cash, xp } = args;
      if (cash > 0 || xp > 0) {
        if (xp > 0) {
          await applyXpAndPatch(ctx, target, [{ reason: 'achievement', label: 'Etkinlik ödülü', amount: xp }], { balance: target.balance + cash });
        } else {
          await patchPlayerWithMetrics(ctx, target, { balance: target.balance + cash });
        }
      }
      await insertNotification(ctx, {
        playerId: target._id,
        type: 'admin_message',
        title: args.title,
        message: cash > 0 || xp > 0
          ? `${args.message}${cash > 0 ? ` · +${fmt(cash)} ₺` : ''}${xp > 0 ? ` · +${fmt(xp)} XP` : ''}`
          : args.message,
        read: false,
        createdAt: now,
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.adminPanel.broadcastBatch, {
        ...args,
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, isDone: page.isDone };
  },
});

// İlan yönetimi: tüm aktif ilanları filtreleyerek getirir.
export const adminListings = query({
  args: {
    search: v.optional(v.string()),
    brand: v.optional(v.string()),
    sort: v.optional(v.union(v.literal('newest'), v.literal('oldest')))
  },
  returns: v.union(v.null(), v.array(v.object({
    id: v.id('listings'), gameId: v.string(), vehicleGameId: v.string(), title: v.string(),
    brand: v.string(), model: v.string(), price: v.number(), sellerName: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')), publishedAt: v.number(),
  }))),
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;

    let all: Array<Doc<'listings'>> = [];
    if (args.search && args.search.trim() !== '') {
      all = await ctx.db
        .query('listings')
        .withSearchIndex('search_all', (q) => q.search('searchTokens', args.search!).eq('status', 'active'))
        .take(SCAN_LIMIT);
    } else {
      all = await ctx.db
        .query('listings')
        .withIndex('by_status', (q) => q.eq('status', 'active'))
        .order('desc')
        .take(SCAN_LIMIT);
    }

    if (args.brand && args.brand !== 'Tümü') {
      all = all.filter(l => l.brand === args.brand);
    }

    if (args.sort === 'oldest') {
      all.sort((a, b) => a.publishedAt - b.publishedAt);
    } else {
      all.sort((a, b) => b.publishedAt - a.publishedAt);
    }

    return all.slice(0, SCAN_LIMIT).map(l => ({
      id: l._id,
      gameId: l.gameId,
      vehicleGameId: l.vehicleGameId,
      title: l.title ?? `${l.brand} ${l.model}`,
      brand: l.brand,
      model: l.model,
      price: l.price,
      sellerName: l.sellerName,
      sellerType: l.sellerType,
      publishedAt: l.publishedAt,
    }));
  },
});

// İlanı zorla sistemden kaldırır.
export const removeListing = mutation({
  args: { listingGameId: v.string(), note: v.optional(v.string()) },
  returns: v.object({ success: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing) throw new Error('İlan bulunamadı.');

    await setListingStatus(ctx, listing._id, 'closed');
    await rejectActiveOffers(ctx, listing.gameId);
    await enqueueListingReportCleanup(ctx, listing.gameId);

    if (listing.sellerType === 'player') {
      const sellerDoc = await ctx.db.get(listing.sellerId as Id<"players">);
      if (sellerDoc) {
         await insertNotification(ctx, {
            playerId: sellerDoc._id,
            type: 'listing_removed',
            title: 'İlanınız kaldırıldı',
            message: `${listing.brand} ${listing.model} ilanınız sistem yöneticisi tarafından kaldırıldı.${args.note ? ` Neden: ${args.note}`:''}`,
            read: false,
            createdAt: Date.now()
         });
      }
    }

    await logAction(ctx, admin, { action: 'remove_listing', detail: listing.gameId, note: args.note });
    return { success: true };
  }
});

// Cold-Start: Sistem sonsuz bakiyesiyle ilanı satın alıp piyasaya nakit enjekte eder ve aracı system-market'e atar.
export const systemBuyListing = mutation({
  args: { listingGameId: v.string(), note: v.optional(v.string()) },
  returns: v.object({ success: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('Geçerli bir aktif ilan bulunamadı.');
    if (listing.sellerType === 'system') throw new Error('Bu araç zaten sistem havuzunda.');

    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    const seller = await ctx.db.get(listing.sellerId as Id<"players">);
    if (!seller) throw new Error('Satıcı bulunamadı.');
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', vehicle.gameId)).unique();
    const price = systemBuyoutPrice(vehicle.marketValue, condition);
    if (!price) throw new Error('Bu aracın kondisyonu için sistem alım teklifi verilemiyor.');

    const now = Date.now();

    const xpRes = await applyXpAndPatch(ctx, seller, [{ reason: 'sale', label: 'Satış', amount: 50 }], {
      balance: seller.balance + price,
      saleCount: seller.saleCount + 1,
      successfulSaleCount: seller.successfulSaleCount + 1,
      totalTradeVolume: seller.totalTradeVolume + price,
      totalProfit: seller.totalProfit + Math.max(0, price - vehicle.marketValue),
    });
    await recordWeeklyActivity(ctx, seller, {
      sales: 1,
      profit: Math.max(0, price - vehicle.marketValue),
      volume: price,
      xp: xpRes.xp - seller.xp,
      trades: 1,
    }, now);

    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle,
      eventKey: `${vehicle.gameId}:admin:${crypto.randomUUID()}`,
      ownerType: 'system',
      ownerId: 'system-market',
      ownerName: 'Sistem',
      acquiredAt: now,
      acquiredPrice: price,
      source: 'admin',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, {
      ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined,
    });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system',
      ownerId: 'system-market',
      ownerName: 'Sistem',
      ownershipSummaryVersion: 1,
      ownershipEventsVersion: 1,
      lastSalePrice: price,
      ownershipHistory,
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');

    await setListingStatus(ctx, listing._id, 'closed');
    await rejectActiveOffers(ctx, listing.gameId, now);
    await enqueueListingReportCleanup(ctx, listing.gameId);

    await insertTransactionWithMetrics(ctx, {
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      buyerType: 'system',
      buyerId: 'system-market',
      buyerName: 'Sistem Bayi',
      sellerType: 'player',
      sellerId: seller._id,
      sellerName: seller.displayName,
      price,
      source: 'listing',
      vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      vehicleBrand: vehicle.brand,
      listingPublishedAt: listing.publishedAt,
      completedAt: now,
    });

    await insertNotification(ctx, {
      playerId: seller._id,
      type: 'sale',
      title: 'Aracınız satıldı!',
      message: `${vehicle.brand} ${vehicle.model} aracınız Sistem Bayi tarafından ${fmt(price)} ₺'ye satın alındı.`,
      read: false,
      createdAt: now,
    });

    await logAction(ctx, admin, { action: 'system_buy_listing', target: seller, amount: price, detail: listing.gameId, note: args.note });
    return { success: true };
  }
});

async function clearBanAndQueueRestore(ctx: MutationCtx, target: Doc<'players'>) {
  const operationToken = crypto.randomUUID();
  await ctx.db.patch(target._id, {
    bannedUntil: undefined,
    banReason: undefined,
    banPermanent: undefined,
    moderationOperationToken: operationToken,
  });
  return await enqueuePlayerModerationJob(ctx, {
    playerId: target._id,
    kind: 'restore',
    operationToken,
  });
}

export const invalidateSuspendedPlayerSessions = internalAction({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, args) => {
    await invalidateSessions(ctx, { userId: args.userId });
    return null;
  },
});

export const releaseExpiredBanForSignIn = internalMutation({
  args: { userId: v.id('users') },
  returns: v.object({ blocked: v.boolean(), permanent: v.boolean(), bannedUntil: v.optional(v.number()), reason: v.optional(v.string()) }),
  handler: async (ctx, args) => {
    const target = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', args.userId)).unique();
    if (!target) return { blocked: false, permanent: false };
    const now = Date.now();
    if (target.banPermanent || (target.bannedUntil ?? 0) > now) {
      return { blocked: true, permanent: Boolean(target.banPermanent), bannedUntil: target.bannedUntil, reason: target.banReason };
    }
    if (target.bannedUntil || target.banReason) {
      await clearBanAndQueueRestore(ctx, target);
    }
    return { blocked: false, permanent: false };
  },
});

// Oyuncuyu oyundan uzaklaştırma (Ban)
export const banPlayer = mutation({
  args: {
    playerId: v.id('players'),
    durationHours: v.number(),
    reason: v.string(),
  },
  returns: v.object({ success: v.boolean(), queued: v.boolean(), jobId: v.id('playerModerationJobs') }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    if (target.role !== 'player') throw new Error('Yöneticiler banlanamaz.');
    const reason = args.reason.trim().slice(0, 200);
    if (reason.length < 3) throw new Error('Uzaklaştırma nedeni en az 3 karakter olmalıdır.');
    if (!Number.isFinite(args.durationHours) || args.durationHours < 0 || args.durationHours > 8_760) throw new Error('Uzaklaştırma süresi geçersiz.');
    const now = Date.now();
    const permanent = args.durationHours === 0;
    const bannedUntil = permanent ? undefined : now + Math.floor(args.durationHours * 60 * 60 * 1000);
    const operationToken = crypto.randomUUID();

    await ctx.db.patch(target._id, {
      bannedUntil,
      banReason: reason,
      banPermanent: permanent || undefined,
      moderationOperationToken: operationToken,
    });
    const jobId = await enqueuePlayerModerationJob(ctx, {
      playerId: target._id,
      kind: 'ban',
      operationToken,
      bannedAt: now,
      bannedUntil,
    });

    await logAction(ctx, admin, {
      action: 'ban_player',
      target: target,
      detail: target.displayName,
      note: `Süre: ${permanent ? 'Süresiz' : args.durationHours + ' saat'}, Neden: ${reason}`
    });
    await ctx.scheduler.runAfter(0, internal.adminPanel.invalidateSuspendedPlayerSessions, { userId: target.userId });

    return { success: true, queued: true, jobId };
  }
});

// Ban kaldırma (unban): bannedUntil/banReason temizlenir.
export const unbanPlayer = mutation({
  args: { playerId: v.id('players') },
  returns: v.object({ success: v.boolean(), queued: v.boolean(), jobId: v.id('playerModerationJobs') }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    if (!target.banPermanent && (!target.bannedUntil || target.bannedUntil <= Date.now()) && !target.banReason) throw new Error('Bu oyuncu şu an banlı değil.');
    const jobId = await clearBanAndQueueRestore(ctx, target);
    await logAction(ctx, admin, {
      action: 'unban_player',
      target,
      detail: target.displayName,
      note: 'Ban kaldırıldı',
    });
    return { success: true, queued: true, jobId };
  },
});

// Sistem İstatistikleri (Makro Ekonomi)
export const getSystemStats = query({
  args: {},
  returns: v.object({ totalScrapIncome: v.number(), totalScrapExpenses: v.number(), totalListingFees: v.number() }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await readSystemStats(ctx);
  }
});
