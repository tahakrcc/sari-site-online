import { v } from 'convex/values';
import { internalMutation, mutation, query, QueryCtx } from './_generated/server';
import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel, xpRequiredForLevel, MAX_PLAYER_LEVEL } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { unlockedAvatarsForLevel, mergeAvatarUnlocks } from '../lib/avatarProgression';
import { resolveVehiclePhotos } from './lib/mappers';
import { applyXpAndPatch } from './lib/playerXp';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const SCAN_LIMIT = 500;

const playerDetailValidator = v.union(v.null(), v.object({
  account: v.object({
    id: v.id('players'), displayName: v.string(), username: v.string(), city: v.string(),
    role: v.union(v.literal('owner'), v.literal('admin'), v.literal('player')),
    status: v.union(v.literal('active'), v.literal('deletion_pending'), v.literal('deleted')),
    createdAt: v.number(), locale: v.union(v.literal('tr'), v.literal('en')),
    bannedUntil: v.optional(v.number()), banReason: v.optional(v.string()),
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
    counterparty: v.string(), source: v.union(v.literal('listing'), v.literal('offer'), v.literal('direct'), v.literal('consignment')), completedAt: v.number(),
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
  args: {},
  handler: async (ctx) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;

    const [players, listings, vehicles, transactions, openReports] = await Promise.all([
      ctx.db.query('players').take(SCAN_LIMIT),
      ctx.db.query('listings').withIndex('by_status', (q) => q.eq('status', 'active')).take(SCAN_LIMIT),
      ctx.db.query('vehicles').take(SCAN_LIMIT),
      ctx.db.query('transactions').take(SCAN_LIMIT),
      ctx.db.query('reports').withIndex('by_status', (q) => q.eq('status', 'open')).take(SCAN_LIMIT),
    ]);

    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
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
        activeListings: listings.length,
        systemListings: listings.filter((l) => l.sellerType === 'system').length,
        vehicles: vehicles.length,
        playerOwnedVehicles: vehicles.filter((v0) => v0.ownerType === 'player').length,
      },
      activity: {
        transactionsTotal: transactions.length,
        transactions24h: recentTx.length,
        volume24h: recentTx.reduce((sum, t) => sum + t.price, 0),
        openReports: openReports.length,
      },
      scanLimit: SCAN_LIMIT,
    };
  },
});

// Oyuncu listesi + arama (ad, kullanıcı adı, şehir, galeri adı).
export const players = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const term = args.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const all = await ctx.db.query('players').take(SCAN_LIMIT);
    return all
      .filter((p) =>
        !term ||
        `${p.displayName} ${p.username} ${p.city} ${p.gallery?.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(term),
      )
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 200)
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

    const [owned, listings, asBuyer, asSeller, actions] = await Promise.all([
      ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).order('desc').take(SCAN_LIMIT),
      ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).order('desc').take(SCAN_LIMIT),
      ctx.db.query('transactions').withIndex('by_buyer', (q) => q.eq('buyerId', player._id)).order('desc').take(SCAN_LIMIT),
      ctx.db.query('transactions').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).order('desc').take(SCAN_LIMIT),
      ctx.db.query('adminActions').withIndex('by_target', (q) => q.eq('targetPlayerId', player._id)).order('desc').take(25),
    ]);
    const ownedPhotos = await resolveVehiclePhotos(ctx, owned);

    const recent = [...asBuyer, ...asSeller]
      .sort((a, b) => b.completedAt - a.completedAt)
      .slice(0, 20)
      .map((t) => ({
        id: t._id,
        vehicleGameId: t.vehicleGameId,
        price: t.price,
        role: t.buyerId === player._id ? ('buyer' as const) : ('seller' as const),
        counterparty: t.buyerId === player._id ? t.sellerName : t.buyerName,
        source: t.source,
        completedAt: t.completedAt,
      }));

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
      inventory: owned.map((vehicle) => ({
        id: vehicle.gameId,
        brand: vehicle.brand,
        model: vehicle.model,
        trim: vehicle.trim,
        year: vehicle.year,
        color: vehicle.color,
        rarity: vehicle.rarity,
        marketValue: vehicle.marketValue,
        category: vehicle.category,
        categoryLabel: vehicle.categoryLabel,
        photoUrls: ownedPhotos.get(vehicle.model3d ?? '') ?? [],
      })),
      listings: listings.filter((l) => l.status === 'active').map((l) => ({ id: l.gameId, title: `${l.brand} ${l.model}`, price: l.price })),
      recentTransactions: recent,
      adminHistory: actions.map((a) => ({
        id: a._id,
        action: a.action,
        amount: a.amount,
        detail: a.detail,
        adminName: a.adminName,
        note: a.note,
        createdAt: a.createdAt,
      })),
    };
  },
});

// Denetim günlüğü (en yeni önce).
export const auditLog = query({
  args: {},
  handler: async (ctx) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const actions = await ctx.db.query('adminActions').withIndex('by_created').order('desc').take(200);
    return actions.map((a) => ({
      id: a._id,
      action: a.action,
      adminName: a.adminName,
      targetName: a.targetName,
      amount: a.amount,
      detail: a.detail,
      note: a.note,
      createdAt: a.createdAt,
    }));
  },
});

// ————————————————————————— Müdahaleler —————————————————————————

// Oyuncuya nakit ekler veya keser (negatif değer kesinti). Bakiye eksiye düşmez.
export const grantCash = mutation({
  args: { playerId: v.id('players'), amount: v.number(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isFinite(args.amount) || args.amount === 0) throw new Error('Geçerli bir tutar girin.');
    if (Math.abs(args.amount) > 1_000_000_000) throw new Error('Tek seferde en fazla 1 milyar ₺ işlenebilir.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const nextBalance = Math.max(0, target.balance + args.amount);
    const applied = nextBalance - target.balance;
    await ctx.db.patch(target._id, { balance: nextBalance });
    await logAction(ctx, admin, { action: 'grant_cash', target, amount: applied, note: args.note });
    await ctx.db.insert('notifications', {
      playerId: target._id,
      type: 'system',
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
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isFinite(args.amount) || args.amount <= 0) throw new Error('XP tutarı sıfırdan büyük olmalıdır.');
    if (args.amount > 10_000_000) throw new Error('Tek seferde en fazla 10.000.000 XP verilebilir.');
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const xpRes = await applyXpAndPatch(ctx, target, [{ reason: 'achievement', label: 'Yönetici XP hediyesi', amount: args.amount }]);
    await logAction(ctx, admin, { action: 'grant_xp', target, amount: args.amount, note: args.note });
    await ctx.db.insert('notifications', {
      playerId: target._id,
      type: 'system',
      title: 'XP hediyesi',
      message: `+${fmt(args.amount)} XP hesabına eklendi. Seviye ${xpRes.level}.${args.note ? ` Not: ${args.note}` : ''}`,
      read: false,
      createdAt: Date.now(),
    });
    await checkAchievements(ctx, target._id);
    return { level: xpRes.level, xp: xpRes.xp };
  },
});

// Oyuncuyu doğrudan bir seviyeye taşır (XP o seviyenin eşiğine ayarlanır).
export const setLevel = mutation({
  args: { playerId: v.id('players'), level: v.number(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const level = Math.floor(args.level);
    if (!Number.isFinite(level) || level < 1 || level > MAX_PLAYER_LEVEL) {
      throw new Error(`Seviye 1 ile ${MAX_PLAYER_LEVEL} arasında olmalıdır.`);
    }
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    const xp = xpRequiredForLevel(level);
    const frames = unlockedFramesForLevel(level);
    await ctx.db.patch(target._id, {
      xp,
      level: levelFromXp(xp),
      levelTitle: levelTitleFor(level),
      unlockedProfileFrames: frames,
      profileFrame: frames.includes(target.profileFrame) ? target.profileFrame : frames[frames.length - 1] ?? 'standard',
      unlockedAvatarStyles: mergeAvatarUnlocks(target.unlockedAvatarStyles ?? ['driver'], unlockedAvatarsForLevel(level)),
    });
    await logAction(ctx, admin, { action: 'set_level', target, amount: level, note: args.note });
    await ctx.db.insert('notifications', {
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
          await ctx.db.patch(target._id, { balance: target.balance + cash });
        }
      }
      await ctx.db.insert('notifications', {
        playerId: target._id,
        type: 'system',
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
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing) throw new Error('İlan bulunamadı.');

    await setListingStatus(ctx, listing._id, 'closed');

    if (listing.sellerType === 'player') {
      const sellerDoc = await ctx.db.get(listing.sellerId as Id<"players">);
      if (sellerDoc) {
         await ctx.db.insert('notifications', {
            playerId: sellerDoc._id,
            type: 'system',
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
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('Geçerli bir aktif ilan bulunamadı.');
    if (listing.sellerType === 'system') throw new Error('Bu araç zaten sistem havuzunda.');

    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', listing.vehicleGameId)).unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    const seller = await ctx.db.get(listing.sellerId as Id<"players">);
    if (!seller) throw new Error('Satıcı bulunamadı.');

    const now = Date.now();

    const xpRes = await applyXpAndPatch(ctx, seller, [{ reason: 'sale', label: 'Satış', amount: 50 }], {
      balance: seller.balance + listing.price,
      saleCount: seller.saleCount + 1,
      successfulSaleCount: seller.successfulSaleCount + 1,
      totalTradeVolume: seller.totalTradeVolume + listing.price,
      totalProfit: seller.totalProfit + Math.max(0, listing.price - vehicle.marketValue),
    });
    await recordWeeklyActivity(ctx, seller, {
      sales: 1,
      profit: Math.max(0, listing.price - vehicle.marketValue),
      volume: listing.price,
      xp: xpRes.xp - seller.xp,
      trades: 1,
    }, now);

    const history = vehicle.ownershipHistory.map((record, index) =>
      index === vehicle.ownershipHistory.length - 1 ? { ...record, releasedAt: now } : record,
    );
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system',
      ownerId: 'system-market',
      ownerName: 'Sistem',
      lastSalePrice: listing.price,
      ownershipHistory: [
        ...history,
        { id: `sys-${crypto.randomUUID()}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem', acquiredAt: now, acquiredPrice: listing.price },
      ],
    });

    await setListingStatus(ctx, listing._id, 'closed');

    await ctx.db.insert('transactions', {
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      buyerType: 'system',
      buyerId: 'system-market',
      buyerName: 'Sistem Bayi',
      sellerType: 'player',
      sellerId: seller._id,
      sellerName: seller.displayName,
      price: listing.price,
      source: 'listing',
      completedAt: now,
    });

    await ctx.db.insert('notifications', {
      playerId: seller._id,
      type: 'sale',
      title: 'Aracınız satıldı!',
      message: `${vehicle.brand} ${vehicle.model} aracınız Sistem Bayi tarafından ${fmt(listing.price)} ₺'ye satın alındı.`,
      read: false,
      createdAt: now,
    });

    await logAction(ctx, admin, { action: 'system_buy_listing', target: seller, amount: listing.price, detail: listing.gameId, note: args.note });
    return { success: true };
  }
});

// Oyuncuyu oyundan uzaklaştırma (Ban)
export const banPlayer = mutation({
  args: {
    playerId: v.id('players'),
    durationHours: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');

    // Admin banlanamaz
    if (target.role !== 'player') throw new Error('Yöneticiler banlanamaz.');

    const now = Date.now();
    // durationHours = 0 ise sınırsız ban (örn. 100 yıl)
    const bannedUntil = args.durationHours === 0
      ? now + 100 * 365 * 24 * 60 * 60 * 1000
      : now + args.durationHours * 60 * 60 * 1000;

    await ctx.db.patch(target._id, {
      bannedUntil,
      banReason: args.reason,
    });

    // Oyuncunun tüm aktif ilanlarını kapat
    const activeListings = await ctx.db
      .query('listings')
      .withIndex('by_seller', (q) => q.eq('sellerId', target._id))
      .filter((q) => q.eq(q.field('status'), 'active'))
      .collect();

    for (const listing of activeListings) {
      await setListingStatus(ctx, listing._id, 'closed');
    }

    await logAction(ctx, admin, {
      action: 'ban_player',
      target: target,
      detail: target.displayName,
      note: `Süre: ${args.durationHours === 0 ? 'Sınırsız' : args.durationHours + ' saat'}, Neden: ${args.reason}`
    });

    return { success: true, closedListings: activeListings.length };
  }
});

// Sistem İstatistikleri (Makro Ekonomi)
export const getSystemStats = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const stats = await ctx.db
      .query('systemStats')
      .withIndex('by_type', (q) => q.eq('type', 'singleton'))
      .unique();

    if (stats) return stats;

    return {
      totalScrapIncome: 0,
      totalScrapExpenses: 0,
      totalListingFees: 0,
    };
  }
});
