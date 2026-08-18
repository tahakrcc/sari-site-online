import { v } from 'convex/values';
import { action, internalQuery, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { getAuthUserId, retrieveAccount, modifyAccountCredentials } from '@convex-dev/auth/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { availableBalance } from './lib/balance';
import { galleryTier, galleryTrustScore, inventorySlots, activeConsignmentLimit, maxCommissionRate, showcaseSlots } from './lib/gallery';
import { isAvatarStyle, mergeAvatarUnlocks, unlockedAvatarsForLevel } from '../lib/avatarProgression';
import { galleryCustomizationById } from '../data/galleryCustomizations';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { blockedPlayerIds } from './lib/blocks';
import { LEGAL_DOCUMENT_VERSION } from '../lib/legal';
import { checkRateLimit } from './lib/rateLimit';

const STARTING_BALANCE = 2_500_000;
// Reaktif oyuncu listelerinde (rehber, takipçi listeleri) istemciye gönderilen azami kayıt.
const DIRECTORY_LIMIT = 250;
export const GALLERY_COST = 750_000;

function toClientPlayer(player: NonNullable<Awaited<ReturnType<typeof currentPlayer>>>, earnedAvatarStyles: string[] = []) {
  const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], earnedAvatarStyles);
  return {
    id: player._id,
    role: player.role,
    displayName: player.displayName,
    username: player.username,
    avatarInitials: player.avatarInitials,
    avatarStyle: unlockedAvatarStyles.includes((player.avatarStyle ?? 'driver') as any) ? (player.avatarStyle ?? 'driver') : 'driver',
    unlockedAvatarStyles,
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
    locale: player.locale ?? 'tr',
    tutorialVersion: player.tutorialVersion,
    tutorialCompletedSteps: player.tutorialCompletedSteps ?? [],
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
          ownedCustomizationIds: player.gallery.ownedCustomizationIds ?? [],
          equippedCustomizationIds: player.gallery.equippedCustomizationIds ?? [],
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
    if (!player) return null;
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    const specialUnlocks = owned.filter((vehicle) => vehicle.rarity !== 'standard').flatMap((vehicle) => ['collector', `vehicle:${vehicle.gameId}`]);
    return toClientPlayer(player, specialUnlocks);
  },
});

export const deleteAccount = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error('Oturum bulunamadı.');
    const player = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', userId)).unique();

    if (player) {
      const playerId = player._id;
      const playerIdString = playerId as string;
      const deletedName = 'Silinmiş Oyuncu';

      const listings = await ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString)).collect();
      for (const listing of listings) {
        if (listing.status === 'active') await rejectActiveOffers(ctx, listing.gameId);
        await ctx.db.patch(listing._id, { status: 'closed', sellerName: deletedName });
      }

      const vehicles = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', playerIdString)).collect();
      for (const vehicle of vehicles) {
        await ctx.db.patch(vehicle._id, { ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: vehicle.ownershipHistory.map((record) => record.ownerId === playerIdString ? { ...record, ownerName: deletedName } : record) });
      }

      // İşlem defteri oyun ekonomisinin bütünlüğü için tutulur; kişisel görünen adlar anonimleştirilir.
      const transactions = [
        ...(await ctx.db.query('transactions').withIndex('by_buyer', (q) => q.eq('buyerId', playerIdString)).collect()),
        ...(await ctx.db.query('transactions').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString)).collect()),
        ...(await ctx.db.query('transactions').withIndex('by_gallery', (q) => q.eq('galleryId', playerIdString)).collect()),
      ];
      for (const transaction of new Map(transactions.map((item) => [item._id, item])).values()) {
        await ctx.db.patch(transaction._id, {
          buyerName: transaction.buyerId === playerIdString ? deletedName : transaction.buyerName,
          sellerName: transaction.sellerId === playerIdString ? deletedName : transaction.sellerName,
        });
      }

      // Açık artırma geçmişi de sonuç doğruluğu korunarak anonimleştirilir.
      const auctions = await ctx.db.query('auctions').collect();
      for (const auction of auctions) {
        const sellerDeleted = auction.sellerId === playerIdString;
        const highestBid = [...auction.bids].sort((a, b) => b.amount - a.amount || a.placedAt - b.placedAt)[0];
        const deletedPlayerIsLeader = highestBid?.bidderId === playerId;
        const bids = auction.bids.map((bid) => bid.bidderId === playerId ? { ...bid, bidderName: deletedName } : bid);
        const winnerDeleted = auction.winnerId === playerIdString;
        if (auction.status !== 'ended' && (sellerDeleted || deletedPlayerIsLeader)) {
          if (highestBid && highestBid.bidderId !== playerId) {
            const bidder = await ctx.db.get(highestBid.bidderId);
            if (bidder) await ctx.db.patch(bidder._id, { reservedBalance: Math.max(0, (bidder.reservedBalance ?? 0) - highestBid.amount) });
          }
          await ctx.db.patch(auction._id, {
            status: 'ended', settledAt: Date.now(), winnerId: undefined, winnerName: undefined,
            winningPrice: undefined, sellerName: sellerDeleted ? deletedName : auction.sellerName, bids,
          });
          continue;
        }
        if (sellerDeleted || winnerDeleted || bids.some((bid, index) => bid.bidderName !== auction.bids[index]?.bidderName)) {
          await ctx.db.patch(auction._id, {
            sellerName: sellerDeleted ? deletedName : auction.sellerName,
            winnerName: winnerDeleted ? deletedName : auction.winnerName,
            bids,
          });
        }
      }

      const deleteByPlayer = async (table: 'promotions' | 'favorites' | 'priceAlerts' | 'weeklyMissionClaims' | 'dailyRewards' | 'notifications') => {
        const docs = await ctx.db.query(table).withIndex('by_player', (q) => q.eq('playerId', playerId)).collect();
        for (const doc of docs) await ctx.db.delete(doc._id);
      };
      for (const table of ['promotions', 'favorites', 'priceAlerts', 'weeklyMissionClaims', 'dailyRewards', 'notifications'] as const) await deleteByPlayer(table);

      const inspections = await ctx.db.query('inspections').withIndex('by_requester', (q) => q.eq('requestedBy', playerId)).collect();
      for (const doc of inspections) await ctx.db.delete(doc._id);
      const reports = await ctx.db.query('reports').withIndex('by_reporter', (q) => q.eq('reporterId', playerId)).collect();
      for (const doc of reports) await ctx.db.delete(doc._id);
      const contentReports = [
        ...(await ctx.db.query('contentReports').withIndex('by_reporter', (q) => q.eq('reporterId', playerId)).collect()),
        ...(await ctx.db.query('contentReports').withIndex('by_subject', (q) => q.eq('targetPlayerId', playerId)).collect()),
      ];
      for (const doc of new Map(contentReports.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);

      const offers = [
        ...(await ctx.db.query('offers').withIndex('by_buyer', (q) => q.eq('buyerId', playerId)).collect()),
        ...(await ctx.db.query('offers').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString)).collect()),
      ];
      for (const doc of new Map(offers.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);

      const threads = [
        ...(await ctx.db.query('messageThreads').withIndex('by_buyer', (q) => q.eq('buyerId', playerId)).collect()),
        ...(await ctx.db.query('messageThreads').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString)).collect()),
      ];
      for (const doc of new Map(threads.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);

      const deals = [
        ...(await ctx.db.query('galleryDeals').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', playerId)).collect()),
        ...(await ctx.db.query('galleryDeals').withIndex('by_seller', (q) => q.eq('sellerId', playerId)).collect()),
      ];
      for (const doc of new Map(deals.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);
      const requests = await ctx.db.query('buyRequests').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', playerId)).collect();
      for (const doc of requests) await ctx.db.delete(doc._id);

      const reviews = [
        ...(await ctx.db.query('reviews').withIndex('by_reviewer', (q) => q.eq('reviewerId', playerId)).collect()),
        ...(await ctx.db.query('reviews').withIndex('by_reviewee', (q) => q.eq('revieweeId', playerId)).collect()),
      ];
      const affectedRevieweeIds = [...new Set(reviews.filter((review) => review.revieweeId !== playerId).map((review) => review.revieweeId))];
      for (const doc of new Map(reviews.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);
      for (const revieweeId of affectedRevieweeIds) {
        const reviewee = await ctx.db.get(revieweeId);
        if (!reviewee) continue;
        const remaining = await ctx.db.query('reviews').withIndex('by_reviewee', (q) => q.eq('revieweeId', revieweeId)).collect();
        const average = remaining.length ? remaining.reduce((sum, review) => sum + review.rating, 0) / remaining.length : 0;
        await ctx.db.patch(revieweeId, { reputationReviewCount: remaining.length, reputationRating: Math.round(average * 10) / 10 });
      }

      const blocks = [
        ...(await ctx.db.query('playerBlocks').withIndex('by_blocker', (q) => q.eq('blockerId', playerId)).collect()),
        ...(await ctx.db.query('playerBlocks').withIndex('by_blocked', (q) => q.eq('blockedId', playerId)).collect()),
      ];
      for (const doc of new Map(blocks.map((item) => [item._id, item])).values()) await ctx.db.delete(doc._id);
      for (const followedId of player.followingPlayerIds) {
        const followed = await ctx.db.get(followedId);
        if (followed) await ctx.db.patch(followed._id, { followerCount: Math.max(0, followed.followerCount - 1) });
      }
      const players = await ctx.db.query('players').collect();
      for (const other of players) {
        if (other._id !== playerId && other.followingPlayerIds.includes(playerId)) {
          await ctx.db.patch(other._id, { followingPlayerIds: other.followingPlayerIds.filter((id) => id !== playerId) });
        }
      }

      const contestEntries = await ctx.db.query('contestEntries').withIndex('by_player', (q) => q.eq('playerId', playerId)).collect();
      for (const entry of contestEntries) {
        const votes = await ctx.db.query('contestVotes').withIndex('by_week', (q) => q.eq('weekKey', entry.weekKey)).collect();
        for (const vote of votes) if (vote.entryId === entry._id) await ctx.db.delete(vote._id);
        await ctx.db.delete(entry._id);
      }
      const contestVotes = await ctx.db.query('contestVotes').withIndex('by_voter', (q) => q.eq('voterId', playerId)).collect();
      for (const vote of contestVotes) await ctx.db.delete(vote._id);
      const contestResults = await ctx.db.query('contestResults').withIndex('by_winner', (q) => q.eq('winnerPlayerId', playerId)).collect();
      for (const result of contestResults) await ctx.db.patch(result._id, { winnerName: deletedName, galleryName: deletedName });

      const listingStats = await ctx.db.query('listingStats').collect();
      for (const stats of listingStats) {
        if (stats.recentViewerIds?.includes(playerId)) {
          await ctx.db.patch(stats._id, { recentViewerIds: stats.recentViewerIds.filter((id) => id !== playerId) });
        }
      }
      const rateLimits = await ctx.db.query('rateLimits').collect();
      for (const limit of rateLimits) if (limit.key.startsWith(`${playerIdString}:`)) await ctx.db.delete(limit._id);

      const legal = await ctx.db.query('legalAcceptances').withIndex('by_user', (q) => q.eq('userId', userId)).collect();
      for (const doc of legal) await ctx.db.delete(doc._id);
      await ctx.db.delete(playerId);
    }

    const sessions = await ctx.db.query('authSessions').withIndex('userId', (q) => q.eq('userId', userId)).collect();
    for (const session of sessions) {
      const refreshTokens = await ctx.db.query('authRefreshTokens').withIndex('sessionId', (q) => q.eq('sessionId', session._id)).collect();
      for (const token of refreshTokens) await ctx.db.delete(token._id);
      const verifiers = await ctx.db.query('authVerifiers').collect();
      for (const verifier of verifiers) if (verifier.sessionId === session._id) await ctx.db.delete(verifier._id);
      await ctx.db.delete(session._id);
    }
    const accounts = await ctx.db.query('authAccounts').withIndex('userIdAndProvider', (q) => q.eq('userId', userId)).collect();
    for (const account of accounts) {
      const codes = await ctx.db.query('authVerificationCodes').withIndex('accountId', (q) => q.eq('accountId', account._id)).collect();
      for (const code of codes) await ctx.db.delete(code._id);
      await ctx.db.delete(account._id);
    }
    await ctx.db.delete(userId);
    return true;
  },
});

// Eski/yarım kalmış profillerde mevcut istatistiklerden hak edilen başarımları geriye dönük açar.
export const syncAchievements = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkAchievements(ctx, player._id);
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    const specialUnlocks = owned.filter((vehicle) => vehicle.rarity !== 'standard').flatMap((vehicle) => ['collector', `vehicle:${vehicle.gameId}`]);
    const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], specialUnlocks);
    const avatarStyle = unlockedAvatarStyles.includes((player.avatarStyle ?? 'driver') as any) ? (player.avatarStyle ?? 'driver') : 'driver';
    if (unlockedAvatarStyles.length !== (player.unlockedAvatarStyles ?? []).length || avatarStyle !== player.avatarStyle) await ctx.db.patch(player._id, { unlockedAvatarStyles, avatarStyle });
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
  args: {
    displayName: v.string(),
    username: v.optional(v.string()),
    city: v.optional(v.string()),
    locale: v.union(v.literal('tr'), v.literal('en')),
    termsAccepted: v.boolean(),
    privacyNoticeAcknowledged: v.boolean(),
    avatarStyle: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error('Oturum bulunamadı.');
    const existing = await ctx.db
      .query('players')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (existing) return existing._id;
    if (!args.termsAccepted || !args.privacyNoticeAcknowledged) throw new Error('Yasal metinler tamamlanmadan profil oluşturulamaz.');
    const authUser = await ctx.db.get(userId);

    const displayName = args.displayName.trim().slice(0, 30) || 'Yeni Oyuncu';
    let username: string;
    if (args.username && args.username.trim()) {
      // Kullanıcının seçtiği ad: format + benzersizlik kontrolü.
      const candidate = args.username.trim().toLocaleLowerCase('en-US');
      if (!/^[a-z0-9_]{3,20}$/.test(candidate)) {
        throw new Error('Kullanıcı adı 3-20 karakter olmalı; yalnızca harf, rakam ve alt çizgi (_) içerebilir.');
      }
      const taken = await ctx.db
        .query('players')
        .withIndex('by_username', (q) => q.eq('username', candidate))
        .unique();
      if (taken) throw new Error('Bu kullanıcı adı alınmış, başka bir tane dene.');
      username = candidate;
    } else {
      // Verilmediyse görünen addan türet, benzersiz olana kadar sayı ekle.
      username = slugifyUsername(displayName);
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
    }

    const level = levelFromXp(0);
    const adminEmails = new Set(
      (process.env.ADMIN_EMAILS ?? '')
        .split(',')
        .map((email) => email.trim().toLocaleLowerCase('tr-TR'))
        .filter(Boolean),
    );
    const role = authUser?.email && adminEmails.has(authUser.email.toLocaleLowerCase('tr-TR')) ? 'admin' : 'player';
    const playerId = await ctx.db.insert('players', {
      userId,
      role,
      displayName,
      username,
      avatarInitials: initialsOf(displayName),
      avatarStyle: 'driver',
      unlockedAvatarStyles: ['driver'],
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
      locale: args.locale,
      tutorialVersion: 1,
      tutorialCompletedSteps: [],
      createdAt: Date.now(),
    });
    const occurredAt = Date.now();
    await ctx.db.insert('legalAcceptances', {
      userId,
      playerId,
      documentType: 'terms',
      documentVersion: LEGAL_DOCUMENT_VERSION,
      locale: args.locale,
      action: 'accepted',
      occurredAt,
    });
    await ctx.db.insert('legalAcceptances', {
      userId,
      playerId,
      documentType: 'privacy_notice',
      documentVersion: LEGAL_DOCUMENT_VERSION,
      locale: args.locale,
      action: 'acknowledged',
      occurredAt,
    });
    return playerId;
  },
});

export const updatePreferences = mutation({
  args: { locale: v.union(v.literal('tr'), v.literal('en')) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await ctx.db.patch(player._id, { locale: args.locale });
  },
});

// Kullanıcı adı → giriş e-postası çözümleyici. Oyuncu, e-posta yerine kullanıcı adıyla
// giriş yapmak istediğinde istemci önce bunu çağırır, dönen e-postayla oturum açar.
// Kullanıcı adları uygulamada zaten herkese açık (@kullaniciadi) ve benzersizdir.
// Bulunamazsa null döner (istemci genel "giriş başarısız" gösterir).
export const emailForUsername = query({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    const username = args.username.trim().toLocaleLowerCase('en-US');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return null;
    const player = await ctx.db
      .query('players')
      .withIndex('by_username', (q) => q.eq('username', username))
      .unique();
    if (!player) return null;
    const user = await ctx.db.get(player.userId);
    return user?.email ?? null;
  },
});

// Girişli kullanıcının giriş e-postası (yalnızca changePassword action'ı için).
export const currentEmail = internalQuery({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    return user?.email ?? null;
  },
});

// Şifre değiştirme: mevcut şifre doğrulanır, sonra yenisi yazılır. Convex Auth'un
// hesap yardımcıları ActionCtx gerektirdiği için action'dır. Oturum geçerli kalır.
export const changePassword = action({
  args: { currentPassword: v.string(), newPassword: v.string() },
  handler: async (ctx, args) => {
    if (args.newPassword.length < 6) throw new Error('Yeni şifre en az 6 karakter olmalı.');
    if (args.newPassword === args.currentPassword) throw new Error('Yeni şifre mevcut şifreyle aynı olamaz.');
    const email = await ctx.runQuery(internal.players.currentEmail, {});
    if (!email) throw new Error('Oturum bulunamadı.');
    // Mevcut şifreyi doğrula (yanlışsa retrieveAccount fırlatır).
    try {
      await retrieveAccount(ctx, { provider: 'password', account: { id: email, secret: args.currentPassword } });
    } catch {
      throw new Error('Mevcut şifre yanlış.');
    }
    await modifyAccountCredentials(ctx, { provider: 'password', account: { id: email, secret: args.newPassword } });
  },
});

export const completeTutorialStep = mutation({
  args: { stepId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.tutorialVersion === undefined) return;
    const stepId = args.stepId.trim().slice(0, 80);
    if (!stepId) return;
    const completed = player.tutorialCompletedSteps ?? [];
    if (completed.includes(stepId)) return;
    await ctx.db.patch(player._id, { tutorialCompletedSteps: [...completed, stepId].slice(-100) });
  },
});

// Rehberi baştan başlatır: tamamlanan adımları temizler ve tutorial'ı aktif eder.
// Oyuncu kendi hesabında ilk-ziyaret rehberini yeniden görmek için kullanır.
export const resetTutorial = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await ctx.db.patch(player._id, { tutorialVersion: 1, tutorialCompletedSteps: [] });
  },
});

export const updateProfile = mutation({
  args: { displayName: v.string(), username: v.string(), city: v.string(), avatarStyle: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const displayName = args.displayName.trim().slice(0, 30);
    if (displayName.length < 2) throw new Error('Görünen ad en az 2 karakter olmalıdır.');
    const username = args.username.trim().toLocaleLowerCase('en-US');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error('Kullanıcı adı 3–20 karakter olmalı; yalnızca harf, rakam ve alt çizgi içermelidir.');
    const usernameOwner = await ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', username)).unique();
    if (usernameOwner && usernameOwner._id !== player._id) throw new Error('Bu kullanıcı adı daha önce alınmış.');
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], owned.some((vehicle) => vehicle.rarity !== 'standard') ? ['collector'] : []);
    const requestedAvatar = args.avatarStyle ?? player.avatarStyle ?? 'driver';
    if (!isAvatarStyle(requestedAvatar) || !unlockedAvatarStyles.includes(requestedAvatar)) throw new Error('Bu avatarın kilidi henüz açılmadı.');
    await ctx.db.patch(player._id, {
      displayName,
      username,
      city: args.city.trim().slice(0, 40) || player.city,
      avatarInitials: initialsOf(displayName),
      avatarStyle: requestedAvatar,
      unlockedAvatarStyles,
    });
  },
});

// Yalnızca avatarı değiştirir (selectFrame gibi). updateProfile'dan ayrıdır ki avatar
// seçimi ad/kullanıcı adı/şehir doğrulamasına takılmasın. Yalnızca kilidin açık olduğunu doğrular.
export const selectAvatar = mutation({
  args: { avatarStyle: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    const unlockedAvatarStyles = mergeAvatarUnlocks(
      player.unlockedAvatarStyles,
      unlockedAvatarsForLevel(player.level),
      player.gallery ? ['dealer'] : [],
      owned.some((vehicle) => vehicle.rarity !== 'standard') ? ['collector'] : [],
    );
    const requested = args.avatarStyle;
    if (!isAvatarStyle(requested) || !unlockedAvatarStyles.includes(requested)) {
      throw new Error('Bu avatarın kilidi henüz açılmadı.');
    }
    await ctx.db.patch(player._id, { avatarStyle: requested, unlockedAvatarStyles });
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
    const limit = (player.gallery ? showcaseSlots(player.level) : 1) + (player.extraShowcaseSlots ?? 0);
    if (!selected && player.showcaseVehicleIds.length >= limit) throw new Error(`Vitrinde en fazla ${limit} araç olabilir. Mağazadan vitrin slotu satın alabilirsin.`);
    await ctx.db.patch(player._id, {
      showcaseVehicleIds: selected
        ? player.showcaseVehicleIds.filter((id) => id !== args.vehicleGameId)
        : [...player.showcaseVehicleIds, args.vehicleGameId],
    });
    if (!selected) await checkAchievements(ctx, player._id);
    return !selected;
  },
});


// Vitrin slotu kapasitesi (parayla artırılabilir).
export const showcaseCapacity = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const base = player.gallery ? showcaseSlots(player.level) : 1;
    const extra = player.extraShowcaseSlots ?? 0;
    return {
      used: player.showcaseVehicleIds.length,
      limit: base + extra,
      extra,
    };
  },
});


export const toggleFollow = mutation({
  args: { targetPlayerId: v.id('players') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.targetPlayerId === player._id) throw new Error('Kendinizi takip edemezsiniz.');
    const target = await ctx.db.get(args.targetPlayerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    const [blockedByMe, blockedByTarget] = await Promise.all([
      ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', target._id)).unique(),
      ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', target._id).eq('blockedId', player._id)).unique(),
    ]);
    if (blockedByMe || blockedByTarget) throw new Error('Engellenen oyuncular takip edilemez.');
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

export const toggleBlock = mutation({
  args: { targetPlayerId: v.id('players') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.targetPlayerId === player._id) throw new Error('Kendinizi engelleyemezsiniz.');
    const target = await ctx.db.get(args.targetPlayerId);
    if (!target) throw new Error('Oyuncu bulunamadı.');
    const existing = await ctx.db
      .query('playerBlocks')
      .withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', target._id))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return false;
    }
    await ctx.db.insert('playerBlocks', { blockerId: player._id, blockedId: target._id, createdAt: Date.now() });
    const playerFollowedTarget = player.followingPlayerIds.includes(target._id);
    const targetFollowedPlayer = target.followingPlayerIds.includes(player._id);
    if (playerFollowedTarget) {
      await ctx.db.patch(player._id, { followingPlayerIds: player.followingPlayerIds.filter((id) => id !== target._id) });
      await ctx.db.patch(target._id, { followerCount: Math.max(0, target.followerCount - 1) });
    }
    if (targetFollowedPlayer) {
      await ctx.db.patch(target._id, { followingPlayerIds: target.followingPlayerIds.filter((id) => id !== player._id) });
      await ctx.db.patch(player._id, { followerCount: Math.max(0, player.followerCount - 1) });
    }
    return true;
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
    if (player.level < 10) throw new Error('Galeri kurmak için Seviye 10 olmalısınız.');
    if (player.gallery) return;
    const name = args.name.trim();
    if (name.length < 3 || name.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
    if (availableBalance(player) < GALLERY_COST) throw new Error(`Galeri kurmak için ${new Intl.NumberFormat('tr-TR').format(GALLERY_COST)} ₺ kullanılabilir bakiye gerekir.`);
    await ctx.db.patch(player._id, {
      balance: player.balance - GALLERY_COST,
      unlockedAvatarStyles: mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), ['dealer']),
      gallery: {
        id: `gallery-${player._id}`,
        name,
        slug: slugify(name),
        description: args.description.trim().slice(0, 120),
        foundedAt: Date.now(),
        theme: args.theme,
        plateText: args.plateText?.trim() || name.substring(0, 8).toUpperCase(),
        logoText: args.logoText?.trim().slice(0, 2).toLocaleUpperCase('tr-TR') || 'SS',
        ownedCustomizationIds: [],
        equippedCustomizationIds: [],
      },
    });
    // Galeri kurma başarımı anında açılsın (bir sonraki oturumu beklemeden).
    await checkAchievements(ctx, player._id);
  },
});

// Galeri kuran tüm oyuncular (arama/keşif için).
export const galleries = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id) : new Set<string>();
    const players = (await ctx.db.query('players').take(100)).filter((player) => player.gallery && !blockedIds.has(player._id) && player.role !== 'admin');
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

// Eski galerilerde modelin parçası olarak görünen çift flamayı bir defaya mahsus
// gerçek envanter kaydına dönüştürür. Yeni galeriler flamayı mağazadan satın alır.
export const migrateLegacyGalleryFlag = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery || player.gallery.ownedCustomizationIds !== undefined) return false;
    await ctx.db.patch(player._id, {
      gallery: { ...player.gallery, ownedCustomizationIds: ['flag-pair'], equippedCustomizationIds: ['flag-pair'] },
    });
    return true;
  },
});

export const purchaseGalleryCustomization = mutation({
  args: { customizationId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'purchaseCustomization', 20, 60_000);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const item = galleryCustomizationById(args.customizationId);
    if (!item) throw new Error('Galeri eşyası bulunamadı.');
    if (galleryTier(player.level) < item.minimumTier) throw new Error(`Bu eşya Tier ${item.minimumTier} galeri gerektirir.`);
    const owned = player.gallery.ownedCustomizationIds ?? [];
    if (owned.includes(item.id)) return false;
    if (availableBalance(player) < item.price) throw new Error('Kullanılabilir bakiye yetersiz.');
    await ctx.db.patch(player._id, {
      balance: player.balance - item.price,
      gallery: {
        ...player.gallery,
        ownedCustomizationIds: [...owned, item.id],
        equippedCustomizationIds: [...(player.gallery.equippedCustomizationIds ?? []), item.id],
      },
    });
    return true;
  },
});

export const toggleGalleryCustomization = mutation({
  args: { customizationId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const owned = player.gallery.ownedCustomizationIds ?? [];
    if (!owned.includes(args.customizationId)) throw new Error('Bu galeri eşyasına sahip değilsiniz.');
    const equipped = player.gallery.equippedCustomizationIds ?? [];
    const active = equipped.includes(args.customizationId);
    await ctx.db.patch(player._id, {
      gallery: { ...player.gallery, equippedCustomizationIds: active ? equipped.filter((id) => id !== args.customizationId) : [...equipped, args.customizationId] },
    });
    return !active;
  },
});

// Tüm gerçek oyuncular (kendisi hariç) — takip durumu ile.
export const directory = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id) : new Set<string>();
    // Tam tablo taraması yapma: reaktif listede istemciye gönderilen oyuncu sayısı sınırlı.
    const players = await ctx.db.query('players').take(DIRECTORY_LIMIT);
    return players
      // Admin (personel) hesapları oyuncu rehberinde görünmez.
      .filter((p) => (!me || p._id !== me._id) && !blockedIds.has(p._id) && p.role !== 'admin')
      .sort((a, b) => b.level - a.level || b.followerCount - a.followerCount)
      .map((p) => ({
        id: p._id,
        displayName: p.displayName,
        username: p.username,
        avatarInitials: p.avatarInitials,
        avatarStyle: p.avatarStyle ?? 'driver',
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

// Bir profilin takipçi ve takip listesini profil kartlarıyla birlikte döndürür.
// İki yöndeki engeller bu listelerde de gizlenir.
export const connections = query({
  args: { playerId: v.id('players') },
  handler: async (ctx, args) => {
    const target = await ctx.db.get(args.playerId);
    if (!target) return null;
    const me = await currentPlayer(ctx);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id) : new Set<string>();
    if (blockedIds.has(target._id)) return null;
    const players = await ctx.db.query('players').take(DIRECTORY_LIMIT);
    const visible = players.filter((player) => !blockedIds.has(player._id));
    const summarize = (player: (typeof players)[number]) => ({
      id: player._id,
      displayName: player.displayName,
      username: player.username,
      avatarStyle: player.avatarStyle ?? 'driver',
      profileFrame: player.profileFrame,
      city: player.city,
      level: player.level,
      levelTitle: player.levelTitle,
      followerCount: player.followerCount,
      galleryName: player.gallery?.name,
    });
    return {
      playerId: target._id,
      displayName: target.displayName,
      followers: visible
        .filter((player) => player.followingPlayerIds.includes(target._id))
        .map(summarize),
      following: visible
        .filter((player) => target.followingPlayerIds.includes(player._id))
        .map(summarize),
    };
  },
});

// Girişli oyuncunun engellediği oyuncular (kaldırma ekranı için).
export const myBlockedPlayers = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentPlayer(ctx);
    if (!me) return [];
    const blocks = await ctx.db
      .query('playerBlocks')
      .withIndex('by_blocker', (q) => q.eq('blockerId', me._id))
      .collect();
    const rows = await Promise.all(
      blocks.map(async (block) => {
        const p = await ctx.db.get(block.blockedId);
        if (!p) return null;
        return {
          id: p._id,
          displayName: p.displayName,
          username: p.username,
          avatarStyle: p.avatarStyle ?? 'driver',
          profileFrame: p.profileFrame,
          city: p.city,
          level: p.level,
          levelTitle: p.levelTitle,
          galleryName: p.gallery?.name,
          blockedAt: block.createdAt,
        };
      }),
    );
    return rows
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => b.blockedAt - a.blockedAt);
  },
});

// Herkese açık profil kartı.
export const publicProfile = query({
  args: { playerId: v.id('players') },
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player) return null;
    const me = await currentPlayer(ctx);
    const block = me
      ? await ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', me._id).eq('blockedId', player._id)).unique()
      : null;
    const blockedByProfile = me
      ? await ctx.db.query('playerBlocks').withIndex('by_pair', (q) => q.eq('blockerId', player._id).eq('blockedId', me._id)).unique()
      : null;
    const contentHidden = Boolean(me && me._id !== player._id && (block || blockedByProfile));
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
      displayName: contentHidden ? 'Gizli Profil' : player.displayName,
      username: contentHidden ? '' : player.username,
      avatarInitials: player.avatarInitials,
      avatarStyle: player.avatarStyle ?? 'driver',
      city: contentHidden ? '' : player.city,
      level: player.level,
      levelTitle: player.levelTitle,
      rating: player.reputationRating,
      reviewCount: player.reputationReviewCount,
      saleCount: player.saleCount,
      successfulSaleCount: player.successfulSaleCount,
      followerCount: player.followerCount,
      followingCount: player.followingPlayerIds.length,
      profileFrame: player.profileFrame,
      showcaseVehicleIds: contentHidden ? [] : player.showcaseVehicleIds,
      gallery: !contentHidden && player.gallery ? {
        name: player.gallery.name,
        slug: player.gallery.slug,
        description: player.gallery.description,
        theme: player.gallery.theme,
        plateText: player.gallery.plateText,
        logoText: player.gallery.logoText ?? 'SS',
        announcement: player.gallery.announcement,
        ownedCustomizationIds: player.gallery.ownedCustomizationIds ?? [],
        equippedCustomizationIds: player.gallery.equippedCustomizationIds ?? [],
        ...galleryStanding,
        benefits: {
          tier: galleryTier(player.level),
          inventorySlots: inventorySlots(player.level),
          consignmentSlots: activeConsignmentLimit(player.level),
          showcaseSlots: showcaseSlots(player.level),
          maxCommissionRate: maxCommissionRate(player.level),
        },
      } : undefined,
      isFollowing: contentHidden ? false : me ? me.followingPlayerIds.includes(player._id) : false,
      isBlocked: Boolean(block),
      blockedByProfile: Boolean(blockedByProfile),
      isSelf: me ? me._id === player._id : false,
    };
  },
});
