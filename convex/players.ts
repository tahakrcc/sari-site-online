import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { getAuthUserId } from '@convex-dev/auth/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { availableBalance } from './lib/balance';
import { galleryTier, galleryTrustScore, inventorySlots, activeConsignmentLimit, maxCommissionRate, showcaseSlots } from './lib/gallery';

const STARTING_BALANCE = 2_500_000;
export const GALLERY_COST = 750_000;

function toClientPlayer(player: NonNullable<Awaited<ReturnType<typeof currentPlayer>>>) {
  return {
    id: player._id,
    role: player.role,
    displayName: player.displayName,
    username: player.username,
    avatarInitials: player.avatarInitials,
    city: player.city,
    balance: player.balance,
    reservedBalance: player.reservedBalance ?? 0,
    availableBalance: availableBalance(player),
    level: player.level,
    xp: player.xp,
    nextLevelXp: nextLevelXpFor(player.level),
    levelTitle: player.levelTitle,
    reputation: { rating: player.reputationRating, reviewCount: player.reputationReviewCount },
    stats: {
      purchaseCount: player.purchaseCount,
      saleCount: player.saleCount,
      successfulSaleCount: player.successfulSaleCount,
      totalTradeVolume: player.totalTradeVolume,
      totalProfit: player.totalProfit,
    },
    followerCount: player.followerCount,
    followingPlayerIds: player.followingPlayerIds,
    achievements: player.achievements,
    profileFrame: player.profileFrame,
    unlockedProfileFrames: player.unlockedProfileFrames,
    showcaseVehicleIds: player.showcaseVehicleIds,
    gallery: player.gallery
      ? {
          id: player.gallery.id,
          ownerId: player._id,
          name: player.gallery.name,
          slug: player.gallery.slug,
          description: player.gallery.description,
          foundedAt: new Date(player.gallery.foundedAt).toISOString(),
          theme: player.gallery.theme,
          plateText: player.gallery.plateText,
          logoText: player.gallery.logoText ?? 'SS',
          announcement: player.gallery.announcement,
          benefits: {
            tier: galleryTier(player.level),
            inventorySlots: inventorySlots(player.level),
            consignmentSlots: activeConsignmentLimit(player.level),
            showcaseSlots: showcaseSlots(player.level),
            maxCommissionRate: maxCommissionRate(player.level),
          },
        }
      : undefined,
    garageContestAwards: (player.garageContestAwards ?? []).map((award) => ({
      weekKey: award.weekKey,
      rank: award.rank,
      title: award.title,
      expiresAt: new Date(award.expiresAt).toISOString(),
    })),
    xpEvents: (player.xpEvents ?? []).map((e) => ({
      id: e.id,
      reason: e.reason,
      label: e.label,
      amount: e.amount,
      createdAt: new Date(e.createdAt).toISOString(),
    })),
  };
}

// Girişli oyuncunun tam profili (null = giriş yok veya profil kurulmamış).
export const me = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    return player ? toClientPlayer(player) : null;
  },
});

// Eski/yarım kalmış profillerde mevcut istatistiklerden hak edilen başarımları geriye dönük açar.
export const syncAchievements = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkAchievements(ctx, player._id);
  },
});

function initialsOf(name: string) {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toLocaleUpperCase('tr-TR') ?? '')
      .join('') || 'SS'
  );
}

function slugifyUsername(name: string) {
  return (
    name
      .toLocaleLowerCase('tr-TR')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20) || 'oyuncu'
  );
}

// İlk giriş sonrası profil oluşturur (idempotent). displayName zorunlu.
export const ensureProfile = mutation({
  args: { displayName: v.string(), city: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error('Oturum bulunamadı.');
    const existing = await ctx.db
      .query('players')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (existing) return existing._id;
    const authUser = await ctx.db.get(userId);

    const displayName = args.displayName.trim().slice(0, 30) || 'Yeni Oyuncu';
    let username = slugifyUsername(displayName);
    // benzersiz kullanıcı adı
    let suffix = 0;
    while (
      await ctx.db
        .query('players')
        .withIndex('by_username', (q) => q.eq('username', suffix ? `${username}${suffix}` : username))
        .unique()
    ) {
      suffix += 1;
    }
    if (suffix) username = `${username}${suffix}`;

    const level = levelFromXp(0);
    const adminEmails = new Set(
      (process.env.ADMIN_EMAILS ?? '')
        .split(',')
        .map((email) => email.trim().toLocaleLowerCase('tr-TR'))
        .filter(Boolean),
    );
    const role = authUser?.email && adminEmails.has(authUser.email.toLocaleLowerCase('tr-TR')) ? 'admin' : 'player';
    return ctx.db.insert('players', {
      userId,
      role,
      displayName,
      username,
      avatarInitials: initialsOf(displayName),
      city: args.city?.trim().slice(0, 40) || 'İstanbul',
      balance: STARTING_BALANCE,
      reservedBalance: 0,
      xp: 0,
      level,
      levelTitle: levelTitleFor(level),
      reputationRating: 0,
      reputationReviewCount: 0,
      purchaseCount: 0,
      saleCount: 0,
      successfulSaleCount: 0,
      totalTradeVolume: 0,
      totalProfit: 0,
      followerCount: 0,
      followingPlayerIds: [],
      achievements: [],
      profileFrame: 'standard',
      unlockedProfileFrames: unlockedFramesForLevel(level),
      showcaseVehicleIds: [],
      createdAt: Date.now(),
    });
  },
});

export const updateProfile = mutation({
  args: { displayName: v.string(), city: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const displayName = args.displayName.trim().slice(0, 30);
    if (displayName.length < 2) throw new Error('Görünen ad en az 2 karakter olmalıdır.');
    await ctx.db.patch(player._id, {
      displayName,
      city: args.city.trim().slice(0, 40) || player.city,
      avatarInitials: initialsOf(displayName),
    });
  },
});

export const toggleShowcase = mutation({
  args: { vehicleGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const owns = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!owns || owns.ownerId !== player._id) throw new Error('Yalnızca sahip olduğunuz aracı vitrine koyabilirsiniz.');
    const selected = player.showcaseVehicleIds.includes(args.vehicleGameId);
    const limit = player.gallery ? showcaseSlots(player.level) : 3;
    if (!selected && player.showcaseVehicleIds.length >= limit) throw new Error(`Vitrinde en fazla ${limit} araç olabilir.`);
    await ctx.db.patch(player._id, {
      showcaseVehicleIds: selected
        ? player.showcaseVehicleIds.filter((id) => id !== args.vehicleGameId)
        : [...player.showcaseVehicleIds, args.vehicleGameId],
    });
    return !selected;
  },
});

export const toggleFollow = mutation({
  args: { targetPlayerId: v.id('players') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.targetPlayerId === player._id) throw new Error('Kendinizi takip edemezsiniz.');
    const target = await ctx.db.get(args.targetPlayerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    const following = player.followingPlayerIds.includes(args.targetPlayerId);
    await ctx.db.patch(player._id, {
      followingPlayerIds: following
        ? player.followingPlayerIds.filter((id) => id !== args.targetPlayerId)
        : [...player.followingPlayerIds, args.targetPlayerId],
    });
    await ctx.db.patch(target._id, { followerCount: Math.max(0, target.followerCount + (following ? -1 : 1)) });
    return !following;
  },
});

function slugify(value: string) {
  return (
    value
      .toLocaleLowerCase('tr-TR')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'galeri'
  );
}

export const selectFrame = mutation({
  args: { frame: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.unlockedProfileFrames.includes(args.frame)) throw new Error('Bu çerçeve henüz açılmadı.');
    await ctx.db.patch(player._id, { profileFrame: args.frame });
  },
});

export const createGallery = mutation({
  args: { name: v.string(), description: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.level < 8) throw new Error('Galeri kurmak için Seviye 8 olmalısınız.');
    if (player.gallery) return;
    const name = args.name.trim();
    if (name.length < 3 || name.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
    if (availableBalance(player) < GALLERY_COST) throw new Error(`Galeri kurmak için ${new Intl.NumberFormat('tr-TR').format(GALLERY_COST)} ₺ kullanılabilir bakiye gerekir.`);
    await ctx.db.patch(player._id, {
      balance: player.balance - GALLERY_COST,
      gallery: {
        id: `gallery-${player._id}`,
        name,
        slug: slugify(name),
        description: args.description.trim().slice(0, 120),
        foundedAt: Date.now(),
        theme: args.theme,
        plateText: args.plateText?.trim() || name.substring(0, 8).toUpperCase(),
        logoText: args.logoText?.trim().slice(0, 2).toLocaleUpperCase('tr-TR') || 'SS',
      },
    });
  },
});

// Galeri kuran tüm oyuncular (arama/keşif için).
export const galleries = query({
  args: {},
  handler: async (ctx) => {
    const players = (await ctx.db.query('players').take(100)).filter((player) => player.gallery);
    const ranked = await Promise.all(players.map(async (player) => {
      const [listings, deals] = await Promise.all([
        ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect(),
        ctx.db.query('galleryDeals').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', player._id)).collect(),
      ]);
      const active = listings.filter((listing) => listing.status === 'active');
      const trustScore = galleryTrustScore({
        rating: player.reputationRating,
        successfulSales: player.successfulSaleCount,
        totalSales: player.saleCount,
        inspectionShareRate: active.length ? active.filter((listing) => listing.inspectionShared).length / active.length : 0,
        acceptedDeals: deals.filter((deal) => deal.status === 'accepted').length,
        cancelledDeals: deals.filter((deal) => deal.status === 'cancelled' || deal.status === 'rejected').length,
      });
      return { player, trustScore };
    }));
    return ranked
      .sort((a, b) => b.trustScore - a.trustScore || b.player.followerCount - a.player.followerCount)
      .map(({ player: p, trustScore }) => ({
        ownerId: p._id,
        name: p.gallery!.name,
        slug: p.gallery!.slug,
        description: p.gallery!.description,
        theme: p.gallery!.theme,
        ownerName: p.displayName,
        username: p.username,
        city: p.city,
        level: p.level,
        rating: p.reputationRating,
        followerCount: p.followerCount,
        showcaseCount: p.showcaseVehicleIds.length,
        tier: galleryTier(p.level),
        logoText: p.gallery!.logoText ?? 'SS',
        trustScore,
        verified: trustScore >= 80 && p.successfulSaleCount >= 5,
      }));
  },
});

export const updateGallery = mutation({
  args: { name: v.string(), description: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const name = args.name.trim();
    if (name.length < 3 || name.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
    await ctx.db.patch(player._id, {
      gallery: { ...player.gallery, name, slug: slugify(name), description: args.description.trim().slice(0, 120), theme: args.theme, plateText: args.plateText?.trim() || player.gallery.plateText, logoText: args.logoText?.trim().slice(0, 2).toLocaleUpperCase('tr-TR') || player.gallery.logoText || 'SS' },
    });
  },
});

// Tüm gerçek oyuncular (kendisi hariç) — takip durumu ile.
export const directory = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    const players = await ctx.db.query('players').collect();
    return players
      .filter((p) => !me || p._id !== me._id)
      .sort((a, b) => b.level - a.level || b.followerCount - a.followerCount)
      .map((p) => ({
        id: p._id,
        displayName: p.displayName,
        username: p.username,
        avatarInitials: p.avatarInitials,
        city: p.city,
        level: p.level,
        levelTitle: p.levelTitle,
        rating: p.reputationRating,
        reviewCount: p.reputationReviewCount,
        saleCount: p.saleCount,
        successfulSaleCount: p.successfulSaleCount,
        followerCount: p.followerCount,
        profileFrame: p.profileFrame,
        showcaseVehicleIds: p.showcaseVehicleIds,
        gallery: p.gallery ? { name: p.gallery.name, slug: p.gallery.slug } : undefined,
        isFollowing: me ? me.followingPlayerIds.includes(p._id) : false,
      }));
  },
});

// Herkese açık profil kartı.
export const publicProfile = query({
  args: { playerId: v.id('players') },
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player) return null;
    const me = await currentPlayer(ctx);
    let galleryStanding: { trustScore: number; verified: boolean } | undefined;
    if (player.gallery) {
      const [listings, deals] = await Promise.all([
        ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect(),
        ctx.db.query('galleryDeals').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', player._id)).collect(),
      ]);
      const activeListings = listings.filter((listing) => listing.status === 'active');
      const inspectionShareRate = activeListings.length
        ? activeListings.filter((listing) => listing.inspectionShared).length / activeListings.length
        : 0;
      const trustScore = galleryTrustScore({
        rating: player.reputationRating,
        successfulSales: player.successfulSaleCount,
        totalSales: player.saleCount,
        inspectionShareRate,
        acceptedDeals: deals.filter((deal) => deal.status === 'accepted').length,
        cancelledDeals: deals.filter((deal) => deal.status === 'cancelled' || deal.status === 'rejected').length,
      });
      galleryStanding = { trustScore, verified: trustScore >= 80 && player.successfulSaleCount >= 5 };
    }
    return {
      id: player._id,
      displayName: player.displayName,
      username: player.username,
      avatarInitials: player.avatarInitials,
      city: player.city,
      level: player.level,
      levelTitle: player.levelTitle,
      rating: player.reputationRating,
      reviewCount: player.reputationReviewCount,
      saleCount: player.saleCount,
      successfulSaleCount: player.successfulSaleCount,
      followerCount: player.followerCount,
      profileFrame: player.profileFrame,
      showcaseVehicleIds: player.showcaseVehicleIds,
      gallery: player.gallery ? {
        name: player.gallery.name,
        slug: player.gallery.slug,
        description: player.gallery.description,
        theme: player.gallery.theme,
        plateText: player.gallery.plateText,
        logoText: player.gallery.logoText ?? 'SS',
        announcement: player.gallery.announcement,
        ...galleryStanding,
        benefits: {
          tier: galleryTier(player.level),
          inventorySlots: inventorySlots(player.level),
          consignmentSlots: activeConsignmentLimit(player.level),
          showcaseSlots: showcaseSlots(player.level),
          maxCommissionRate: maxCommissionRate(player.level),
        },
      } : undefined,
      isFollowing: me ? me.followingPlayerIds.includes(player._id) : false,
      isSelf: me ? me._id === player._id : false,
    };
  },
});
