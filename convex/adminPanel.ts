import { v } from 'convex/values';
import { mutation, query, MutationCtx, QueryCtx } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { requirePlayer } from './lib/players';
import { applyXp } from './lib/xp';
import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel, xpRequiredForLevel, MAX_PLAYER_LEVEL } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { unlockedAvatarsForLevel, mergeAvatarUnlocks } from '../lib/avatarProgression';
import { resolveVehiclePhotos } from './lib/mappers';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const SCAN_LIMIT = 500;

// Tüm admin panel işlemleri bu kapıdan geçer.
async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<Doc<'players'>> {
  const player = await requirePlayer(ctx);
  if (player.role !== 'admin') throw new Error('Bu işlem yalnızca admin hesaplarına açıktır.');
  return player;
}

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
async function logAction(
  ctx: MutationCtx,
  admin: Doc<'players'>,
  entry: { action: string; target?: Doc<'players'> | null; amount?: number; detail?: string; note?: string },
) {
  await ctx.db.insert('adminActions', {
    adminId: admin._id,
    adminName: admin.displayName,
    action: entry.action,
    targetPlayerId: entry.target?._id,
    targetName: entry.target?.displayName,
    amount: entry.amount,
    detail: entry.detail,
    note: entry.note?.trim().slice(0, 200) || undefined,
    createdAt: Date.now(),
  });
}

// ————————————————————————— Sorgular —————————————————————————

// Panel ana ekranı: oyunun genel sağlık göstergeleri.
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;

    const [players, listings, vehicles, auctions, transactions, openReports] = await Promise.all([
      ctx.db.query('players').take(SCAN_LIMIT),
      ctx.db.query('listings').withIndex('by_status', (q) => q.eq('status', 'active')).take(SCAN_LIMIT),
      ctx.db.query('vehicles').take(SCAN_LIMIT),
      ctx.db.query('auctions').withIndex('by_status', (q) => q.eq('status', 'active')).take(SCAN_LIMIT),
      ctx.db.query('transactions').take(SCAN_LIMIT),
      ctx.db.query('reports').withIndex('by_status', (q) => q.eq('status', 'open')).take(SCAN_LIMIT),
    ]);

    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const recentTx = transactions.filter((t) => t.completedAt >= dayAgo);
    const moneySupply = players.reduce((sum, p) => sum + p.balance, 0);
    const escrow = players.reduce((sum, p) => sum + (p.reservedBalance ?? 0), 0);

    return {
      players: {
        total: players.length,
        admins: players.filter((p) => p.role === 'admin').length,
        galleries: players.filter((p) => p.gallery).length,
        newToday: players.filter((p) => p.createdAt >= dayAgo).length,
      },
      economy: {
        moneySupply,
        escrow,
        averageBalance: players.length ? Math.round(moneySupply / players.length) : 0,
        richest: [...players].sort((a, b) => b.balance - a.balance).slice(0, 5)
          .map((p) => ({ id: p._id, name: p.displayName, balance: p.balance })),
      },
      market: {
        activeListings: listings.length,
        systemListings: listings.filter((l) => l.sellerType === 'system').length,
        vehicles: vehicles.length,
        playerOwnedVehicles: vehicles.filter((v0) => v0.ownerType === 'player').length,
        activeAuctions: auctions.length,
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
        reservedBalance: p.reservedBalance ?? 0,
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
  handler: async (ctx, args) => {
    const admin = await currentAdmin(ctx);
    if (!admin) return null;
    const player = await ctx.db.get(args.playerId);
    if (!player) return null;

    const [owned, listings, asBuyer, asSeller, actions] = await Promise.all([
      ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect(),
      ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect(),
      ctx.db.query('transactions').withIndex('by_buyer', (q) => q.eq('buyerId', player._id)).collect(),
      ctx.db.query('transactions').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect(),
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
        createdAt: player.createdAt,
        locale: player.locale ?? 'tr',
      },
      wallet: {
        balance: player.balance,
        reservedBalance: player.reservedBalance ?? 0,
        available: player.balance - (player.reservedBalance ?? 0),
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

    const xpRes = applyXp(target, [{ reason: 'achievement', label: 'Yönetici XP hediyesi', amount: args.amount }]);
    await ctx.db.patch(target._id, xpRes);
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

// Sistem havuzundaki bir aracı oyuncuya hediye eder (sahiplik geçmişi korunur).
export const grantVehicle = mutation({
  args: { playerId: v.id('players'), vehicleGameId: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId)).unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    if (vehicle.ownerId === target._id) throw new Error('Araç zaten bu oyuncuda.');

    // Araç satıştaysa ilanı kapat (aynı araç iki yerde olmasın).
    const listings = await ctx.db.query('listings').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId)).collect();
    for (const listing of listings) {
      if (listing.status === 'active') await ctx.db.patch(listing._id, { status: 'closed' });
    }

    const now = Date.now();
    const history = vehicle.ownershipHistory.map((record, index) =>
      index === vehicle.ownershipHistory.length - 1 ? { ...record, releasedAt: now } : record,
    );
    await ctx.db.patch(vehicle._id, {
      ownerType: 'player',
      ownerId: target._id,
      ownerName: target.displayName,
      ownershipHistory: [
        ...history,
        { id: `own-${crypto.randomUUID()}`, ownerType: 'player' as const, ownerId: target._id, ownerName: target.displayName, acquiredAt: now, acquiredPrice: 0 },
      ],
    });
    await logAction(ctx, admin, {
      action: 'grant_vehicle',
      target,
      detail: `${vehicle.brand} ${vehicle.model} (${vehicle.gameId})`,
      note: args.note,
    });
    await ctx.db.insert('notifications', {
      playerId: target._id,
      vehicleGameId: vehicle.gameId,
      type: 'system',
      title: 'Araç hediyesi',
      message: `${vehicle.brand} ${vehicle.model} ${vehicle.trim} garajına eklendi.${args.note ? ` Not: ${args.note}` : ''}`,
      read: false,
      createdAt: now,
    });
    return { vehicleGameId: vehicle.gameId };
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

// Oyuncunun rolünü değiştirir. Son admin hesabının yetkisi kaldırılamaz.
export const setRole = mutation({
  args: { playerId: v.id('players'), role: v.union(v.literal('player'), v.literal('admin')), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.playerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    // Güvenlik: panelden HİÇBİR kullanıcıya admin verilemez. Admin yalnızca sunucu ortam
    // değişkeni ADMIN_EMAILS'te tanımlı e-postayla, kayıt anında belirlenir (tek/sabit admin).
    if (args.role === 'admin') throw new Error('Admin yetkisi panelden verilemez. Yalnızca ADMIN_EMAILS ile tanımlanır.');
    if (target.role === args.role) return { role: args.role };
    if (args.role === 'player') {
      const admins = (await ctx.db.query('players').take(SCAN_LIMIT)).filter((p) => p.role === 'admin');
      if (admins.length <= 1) throw new Error('Sistemdeki son admin hesabının yetkisi kaldırılamaz.');
    }
    await ctx.db.patch(target._id, { role: args.role });
    await logAction(ctx, admin, { action: 'set_role', target, detail: args.role, note: args.note });
    return { role: args.role };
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

    const targets = await ctx.db.query('players').take(SCAN_LIMIT);
    const now = Date.now();
    for (const target of targets) {
      if (cash > 0 || xp > 0) {
        const xpRes = xp > 0 ? applyXp(target, [{ reason: 'achievement', label: 'Etkinlik ödülü', amount: xp }]) : null;
        await ctx.db.patch(target._id, {
          balance: target.balance + cash,
          ...(xpRes ?? {}),
        });
      }
      await ctx.db.insert('notifications', {
        playerId: target._id,
        type: 'system',
        title,
        message: cash > 0 || xp > 0
          ? `${message}${cash > 0 ? ` · +${fmt(cash)} ₺` : ''}${xp > 0 ? ` · +${fmt(xp)} XP` : ''}`
          : message,
        read: false,
        createdAt: now,
      });
    }
    await logAction(ctx, admin, {
      action: 'broadcast',
      amount: cash,
      detail: `${targets.length} oyuncu · ${xp} XP`,
      note: title,
    });
    return { reached: targets.length, cash, xp };
  },
});
