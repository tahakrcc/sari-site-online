import { internalMutation, mutation } from './functions';
import { metricCounters } from './lib/shardedMetrics';
import { galleryCapacities, galleryRenderCustomizations } from '../shared/galleryUpgrades';
import { canonicalCity } from '../shared/city';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { action, internalQuery, query } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internal } from './_generated/api';
import { getAuthSessionId, getAuthUserId, retrieveAccount, modifyAccountCredentials } from '@convex-dev/auth/server';
import { currentPlayer, currentPlayerIncludingDeletion, requirePlayer } from './lib/players';
import { eligibleFeatureUnlocks, isFeatureUnlockId } from '../shared/featureUnlocks';
import { setListingStatus } from "./lib/aggregations";
import { adjustListingFavoriteCount, adjustSystemMetrics, patchPlayerWithMetrics, recordGalleryCreated, recordNewPlayerMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange, syncDirectoryMembership } from './lib/metrics';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';
import { effectiveFrameUnlocks, levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel } from './lib/leveling';
import { checkAchievements } from './lib/achievements';
import { availableBalance } from './lib/balance';
import { isSystemUsername } from './lib/systemAccounts';
import { galleryWeeklyUpkeep } from './lib/economy';
import { galleryTier, galleryTrustScore, maxCommissionRate, galleryProgressionValidator, showcaseSlots } from './lib/gallery';
import { isAvatarStyle, mergeAvatarUnlocks, unlockedAvatarsForLevel } from '../lib/avatarProgression';
import { galleryCustomizationById } from '../data/galleryCustomizations';
import { earnedBadgeIds } from '../data/badges';
import { insertNotification } from './lib/commonCounters';
import { blockedPlayerIds } from './lib/blocks';
import { LEGAL_DOCUMENT_VERSION } from '../lib/legal';
import { checkRateLimit } from './lib/rateLimit';
import { syncListingGalleryFields } from './lib/galleryDenorm';
import { changePasswordPolicyError } from '../shared/passwordPolicy';
import { newGalleryProgression, galleryProgression } from '../shared/galleryProgression';
import { GALLERY_CREATION_COST, GALLERY_CREATION_MIN_LEVEL, GALLERY_CREATION_MIN_SALES, STARTING_BALANCE } from '../shared/economyConfig';
import { MAX_SHOWCASE_VEHICLES, clampShowcaseVehicleIds } from '../shared/showcase';
import { setGalleryPlacement } from './lib/galleryPlacement';
import { normalizeUsername, usernameRegistrationError, displayNamePolicyError } from '../shared/usernamePolicy';
import { isAdminRole } from '../shared/roles';
import { hasUnlimitedMoney, UNLIMITED_MONEY_VALUE } from '../shared/economyPrivileges';
import { TUTORIAL_CHOICE, TUTORIAL_VERSION } from '../shared/tutorial';
import type { Doc, Id } from './_generated/dataModel';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { normalizeSearchText } from '../shared/search';
import { isDirectoryEligiblePlayer } from './lib/playerDirectory';
import { enqueuePlayerModerationJob } from './lib/playerModerationJobs';

// Reaktif oyuncu listelerinde (rehber, takipçi listeleri) istemciye gönderilen azami kayıt.
const DIRECTORY_LIMIT = 250;
export const GALLERY_COST = GALLERY_CREATION_COST;

const roleValidator = v.union(v.literal('player'), v.literal('admin'), v.literal('owner'));

function directorySearchText(player: { displayName: string; username: string; city: string; gallery?: { name: string } }): string {
  return normalizeSearchText([player.displayName, player.username, player.city, player.gallery?.name ?? ''].join(' '));
}

function gallerySearchText(player: { displayName: string; username: string; city: string; gallery?: { name: string } }): string {
  return player.gallery ? directorySearchText(player) : '';
}

async function firstOwnedCollectibleVehicle(ctx: Pick<QueryCtx | MutationCtx, 'db'>, playerId: Id<'players'>) {
  const [beforeStandard, afterStandard] = await Promise.all([
    ctx.db.query('vehicles')
      .withIndex('by_owner_rarity', (q) => q.eq('ownerId', playerId).lt('rarity', 'standard'))
      .first(),
    ctx.db.query('vehicles')
      .withIndex('by_owner_rarity', (q) => q.eq('ownerId', playerId).gt('rarity', 'standard'))
      .first(),
  ]);
  return beforeStandard ?? afterStandard;
}

async function collectibleAvatarUnlocksForRequest(
  ctx: Pick<QueryCtx | MutationCtx, 'db'>,
  playerId: Id<'players'>,
  requestedAvatar?: string,
) {
  const firstCollectible = await firstOwnedCollectibleVehicle(ctx, playerId);
  const unlocks = firstCollectible ? ['collector', `vehicle:${firstCollectible.gameId}`] : [];
  if (!requestedAvatar?.startsWith('vehicle:')) return unlocks;
  const gameId = requestedAvatar.slice('vehicle:'.length);
  const requestedVehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique();
  if (requestedVehicle?.ownerType === 'player' && requestedVehicle.ownerId === playerId && requestedVehicle.rarity !== 'standard') {
    unlocks.push(requestedAvatar);
  }
  return unlocks;
}

async function galleryStandingForPlayer(
  ctx: QueryCtx,
  player: Pick<Doc<'players'>, '_id' | 'reputationRating' | 'successfulSaleCount' | 'saleCount'>,
) {
  const stats = await ctx.db
    .query('galleryStats')
    .withIndex('by_galleryOwnerId', (q) => q.eq('galleryOwnerId', player._id))
    .unique();
  if (stats) {
    const trustScore = galleryTrustScore({
      rating: player.reputationRating,
      successfulSales: player.successfulSaleCount,
      totalSales: player.saleCount,
      inspectionShareRate: stats.activeListingCount
        ? stats.inspectionSharedActiveListingCount / stats.activeListingCount
        : 0,
      acceptedDeals: stats.acceptedDealCount,
      cancelledDeals: stats.cancelledDealCount + stats.rejectedDealCount,
    });
    return { trustScore, verified: trustScore >= 80 && player.successfulSaleCount >= 5 };
  }

  // Migration tamamlanana kadar eski dağıtımlarda güvenli geri dönüş.
  const [listings, deals] = await Promise.all([
    ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', player._id).eq('status', 'active')).take(250),
    ctx.db.query('galleryDeals').withIndex('by_gallery', (q) => q.eq('galleryOwnerId', player._id)).take(500),
  ]);
  const trustScore = galleryTrustScore({
    rating: player.reputationRating,
    successfulSales: player.successfulSaleCount,
    totalSales: player.saleCount,
    inspectionShareRate: listings.length
      ? listings.filter((listing) => listing.inspectionShared).length / listings.length
      : 0,
    acceptedDeals: deals.filter((deal) => deal.status === 'accepted').length,
    cancelledDeals: deals.filter((deal) => deal.status === 'cancelled' || deal.status === 'rejected').length,
  });
  return { trustScore, verified: trustScore >= 80 && player.successfulSaleCount >= 5 };
}

const galleryBenefitsValidator = v.object({
  tier: v.number(), inventorySlots: v.number(), consignmentSlots: v.number(),
  showcaseSlots: v.number(), maxCommissionRate: v.number(), progression: v.optional(galleryProgressionValidator),
});
const clientPlayerValidator = v.object({
  id: v.id('players'), role: roleValidator, bannedUntil: v.optional(v.number()), banReason: v.optional(v.string()), banPermanent: v.optional(v.boolean()),
  displayName: v.string(), username: v.string(), avatarInitials: v.string(), avatarStyle: v.string(),
  unlockedAvatarStyles: v.array(v.string()), city: v.string(), balance: v.number(), availableBalance: v.number(), blockedBalance: v.number(),
  level: v.number(), xp: v.number(), nextLevelXp: v.number(), levelTitle: v.string(),
  reputation: v.object({ rating: v.number(), reviewCount: v.number() }),
  stats: v.object({ purchaseCount: v.number(), saleCount: v.number(), successfulSaleCount: v.number(), totalTradeVolume: v.number(), totalProfit: v.number() }),
  followerCount: v.number(), followingPlayerIds: v.array(v.id('players')),
  achievements: v.array(v.object({ id: v.string(), title: v.string(), description: v.string(), unlockedAt: v.optional(v.string()) })),
  profileFrame: v.string(), unlockedProfileFrames: v.array(v.string()), equippedBadgeId: v.optional(v.string()),
  temporaryBadgeId: v.optional(v.string()), temporaryBadgeExpiresAt: v.optional(v.number()), showcaseVehicleIds: v.array(v.string()),
  locale: v.union(v.literal('tr'), v.literal('en')), tutorialVersion: v.optional(v.number()), tutorialCompletedSteps: v.array(v.string()),
  acknowledgedFeatureUnlocks: v.array(v.string()),
  gallery: v.optional(v.object({
    id: v.string(), ownerId: v.id('players'), name: v.string(), slug: v.string(), description: v.string(),
    foundedAt: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.string(),
    announcement: v.optional(v.string()), ownedCustomizationIds: v.array(v.string()), equippedCustomizationIds: v.array(v.string()),
      floorCount: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))), garageOwned: v.optional(v.boolean()), garageVehicleId: v.optional(v.string()),
    benefits: galleryBenefitsValidator,
  })),
  garageContestAwards: v.array(v.object({ weekKey: v.string(), rank: v.number(), title: v.string(), expiresAt: v.string() })),
  xpEvents: v.array(v.object({ id: v.string(), reason: v.string(), label: v.string(), amount: v.number(), createdAt: v.string() })),
  ownedVehicleCount: v.number(),
  deletionRequestedAt: v.optional(v.number()), deletionDeadlineAt: v.optional(v.number()),
});

const directoryPlayerValidator = v.object({
  id: v.id('players'), displayName: v.string(), username: v.string(), avatarInitials: v.string(), avatarStyle: v.string(),
  city: v.string(), level: v.number(), levelTitle: v.string(), rating: v.number(), reviewCount: v.number(),
  saleCount: v.number(), successfulSaleCount: v.number(), followerCount: v.number(), profileFrame: v.string(),
  showcaseVehicleIds: v.array(v.string()), gallery: v.optional(v.object({ name: v.string(), slug: v.string(), logoText: v.optional(v.string()) })), isFollowing: v.boolean(),
});

// Rehber kartları sayfalıdır; bu sayı yüklenen sayfalardan değil, hazır
// operasyon sayacından gelir. Kişinin kendisi ve engelledikleri toplam
// oyuncu nüfusuna dahildir; kapalı/yönetici/sistem hesapları değildir.
export const directoryTotal = query({
  args: {},
  returns: v.union(v.null(), v.number()),
  handler: async (ctx) => {
    const viewer = await requirePlayer(ctx);
    if (!isAdminRole(viewer.role)) throw new Error('Yönetici yetkisi gerekli.');
    const metrics = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
    if (metrics?.directoryCountReadyAt !== undefined && metrics.directoryPlayerCount !== undefined) {
      return Math.max(0, metrics.directoryPlayerCount + await metricCounters.count(ctx, 'global:directoryPlayerCount'));
    }
    // Backfill bitmeden ham totalPlayers'a güvenme. Küçük rehberlerde sınırlı
    // indeks okuması kesin sonuç verir; büyüklerinde sayı bilinmiyor gösterilir.
    const smallDirectory = await ctx.db.query('players')
      .withIndex('by_role', (q) => q.eq('role', 'player')).take(101);
    return smallDirectory.length <= 100
      ? smallDirectory.filter(isDirectoryEligiblePlayer).length
      : null;
  },
});
const connectionPlayerValidator = v.object({
  id: v.id('players'), displayName: v.string(), username: v.string(), avatarStyle: v.string(), profileFrame: v.string(),
  city: v.string(), level: v.number(), levelTitle: v.string(), followerCount: v.number(), galleryName: v.optional(v.string()), galleryLogoText: v.optional(v.string()),
});

function toClientPlayer(player: NonNullable<Awaited<ReturnType<typeof currentPlayer>>>, earnedAvatarStyles: string[] = [], followingPlayerIds = player.followingPlayerIds, ownedVehicleCount = 0) {
  const adminUnlocks = isAdminRole(player.role) ? ['admin'] : [];
  const clientBalance = hasUnlimitedMoney(player) ? UNLIMITED_MONEY_VALUE : player.balance;
  const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], earnedAvatarStyles, adminUnlocks);
  return {
    id: player._id,
    role: player.role,
    bannedUntil: player.bannedUntil,
    banReason: player.banReason,
    banPermanent: player.banPermanent,
    displayName: player.displayName,
    username: player.username,
    avatarInitials: player.avatarInitials,
    avatarStyle: unlockedAvatarStyles.includes((player.avatarStyle ?? 'driver') as any) ? (player.avatarStyle ?? 'driver') : 'driver',
    unlockedAvatarStyles,
    city: player.city,
    balance: clientBalance,
    availableBalance: availableBalance(player),
    blockedBalance: player.blockedBalance ?? 0,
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
    followingPlayerIds,
    achievements: player.achievements,
    profileFrame: player.profileFrame,
    unlockedProfileFrames: effectiveFrameUnlocks(player.level, player.role, player.unlockedProfileFrames, Boolean(player.gallery)),
    equippedBadgeId: player.equippedBadgeId,
    temporaryBadgeId: player.temporaryBadgeId,
    temporaryBadgeExpiresAt: player.temporaryBadgeExpiresAt,
    showcaseVehicleIds: clampShowcaseVehicleIds(player.showcaseVehicleIds),
    locale: player.locale ?? 'tr',
    tutorialVersion: player.tutorialVersion,
    tutorialCompletedSteps: player.tutorialCompletedSteps ?? [],
    acknowledgedFeatureUnlocks: player.acknowledgedFeatureUnlocks ?? [],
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
          logoText: player.gallery.logoText ?? 'SA',
          announcement: player.gallery.announcement,
          floorCount: player.gallery.floorCount, garageOwned: player.gallery.garageOwned, garageVehicleId: player.gallery.garageVehicleId,
          ownedCustomizationIds: player.gallery.ownedCustomizationIds ?? [],
          equippedCustomizationIds: galleryRenderCustomizations(player.gallery),
          benefits: {
            tier: galleryTier(player),
            inventorySlots: galleryCapacities(player).inventory,
            consignmentSlots: galleryCapacities(player).consignment,
            showcaseSlots: showcaseSlots(player.level),
            maxCommissionRate: maxCommissionRate(player),
            progression: galleryProgression(player),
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
    ownedVehicleCount,
    deletionRequestedAt: player.deletionRequestedAt,
    deletionDeadlineAt: player.deletionDeadlineAt,
  };
}

// Girişli oyuncunun tam profili (null = giriş yok veya profil kurulmamış).
export const me = query({
  args: {},
  returns: v.union(v.null(), clientPlayerValidator),
  handler: async (ctx) => {
    const player = await currentPlayerIncludingDeletion(ctx);
    if (!player) return null;
    // Açılışta yüzlerce standart araç belgesini okumaya gerek yok: avatar
    // kilitleri yalnızca rarity !== "standard" araçlardan doğar. Mevcut bileşik
    // indeksle standardın iki tarafını paralel okuyarak davranışı koruruz.
    const [firstCollectible, follows, ownershipSummary] = await Promise.all([
      firstOwnedCollectibleVehicle(ctx, player._id),
      ctx.db.query('playerFollows')
        .withIndex('by_follower', (q) => q.eq('followerId', player._id))
        .take(DIRECTORY_LIMIT),
      ctx.db.query('vehicleOwnershipSummaries')
        .withIndex('by_playerId', (q) => q.eq('playerId', player._id))
        .unique(),
    ]);
    const followingPlayerIds = follows.length > 0 ? follows.map((follow) => follow.followedId) : player.followingPlayerIds;
    const specialUnlocks = firstCollectible ? ['collector', `vehicle:${firstCollectible.gameId}`] : [];
    return toClientPlayer(player, specialUnlocks, followingPlayerIds, ownershipSummary?.activeOwnedCount ?? 0);
  },
});

const DELETION_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
// Ürün kuralları tek oyuncunun aktif ilan/garaj sayısını bunun altında tutar;
// beklenmedik eski/import verileri için sıfır gecikmeli devam işi yine çalışır.
const ACCOUNT_ARCHIVE_BATCH = 100;

async function archiveAccountBatch(ctx: MutationCtx, playerId: Id<'players'>, requestedAt: number, deadlineAt: number) {
  const playerIdString = playerId as string;
  const listings = await ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', playerIdString).eq('status', 'active')).take(ACCOUNT_ARCHIVE_BATCH);
  for (const listing of listings) {
    await rejectActiveOffers(ctx, listing.gameId);
    await setListingStatus(ctx, listing._id, 'closed');
  }
  const consignedListings = await ctx.db.query('listings').withIndex('by_consignor_status', (q) => q.eq('consignedById', playerId).eq('status', 'active')).take(ACCOUNT_ARCHIVE_BATCH);
  for (const listing of consignedListings) {
    if (listing.status !== 'active') continue;
    await rejectActiveOffers(ctx, listing.gameId);
    await setListingStatus(ctx, listing._id, 'closed');
  }
  const vehicles = await ctx.db.query('vehicles').withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', playerIdString).eq('deletionArchiveState', undefined)).take(ACCOUNT_ARCHIVE_BATCH);
  for (const vehicle of vehicles) {
    await recordVehicleOwnershipChange(ctx, vehicle, {
      ownerType: vehicle.ownerType, ownerId: vehicle.ownerId, deletionArchiveState: 'grace',
    });
    await ctx.db.patch(vehicle._id, {
      deletionArchiveState: 'grace',
      deletionArchivedAt: requestedAt,
      deletionDeadlineAt: deadlineAt,
      eligibleForReplenishment: false,
      ownershipSummaryVersion: 1,
    });
  }
  // Bildirim cihazları hesap silme talebi verildiği anda devre dışı kalır.
  // Sabit bir ilk-100 tavanı yerine aynı devam zinciri bütün kayıtları siler.
  const pushRegistrations = await ctx.db
    .query('pushTokenRegistrations')
    .withIndex('by_player', (q) => q.eq('playerId', playerId))
    .take(ACCOUNT_ARCHIVE_BATCH);
  for (const registration of pushRegistrations) await ctx.db.delete(registration._id);
  return listings.length === ACCOUNT_ARCHIVE_BATCH
    || consignedListings.length === ACCOUNT_ARCHIVE_BATCH
    || vehicles.length === ACCOUNT_ARCHIVE_BATCH
    || pushRegistrations.length === ACCOUNT_ARCHIVE_BATCH;
}

async function restoreVehicleBatch(ctx: MutationCtx, playerId: Id<'players'>) {
  const archived = await ctx.db.query('vehicles').withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', playerId).eq('deletionArchiveState', 'grace')).take(ACCOUNT_ARCHIVE_BATCH);
  for (const vehicle of archived) {
    await recordVehicleOwnershipChange(ctx, vehicle, {
      ownerType: vehicle.ownerType, ownerId: vehicle.ownerId, deletionArchiveState: undefined,
    });
    await ctx.db.patch(vehicle._id, { deletionArchiveState: undefined, deletionArchivedAt: undefined, deletionDeadlineAt: undefined, deletionTombstoneId: undefined, eligibleForReplenishment: undefined, ownershipSummaryVersion: 1 });
  }
  return archived.length === ACCOUNT_ARCHIVE_BATCH;
}

export const continueAccountArchive = internalMutation({
  args: { playerId: v.id('players'), requestedAt: v.number(), deadlineAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player || player.deletionRequestedAt !== args.requestedAt || player.accountStatus === 'deleted') return null;
    if (await archiveAccountBatch(ctx, args.playerId, args.requestedAt, args.deadlineAt)) {
      await ctx.scheduler.runAfter(0, internal.players.continueAccountArchive, args);
    }
    return null;
  },
});

export const continueAccountRestore = internalMutation({
  args: { playerId: v.id('players'), lifecycleToken: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player || player.accountStatus !== 'active' || player.accountLifecycleToken !== args.lifecycleToken) return null;
    if (await restoreVehicleBatch(ctx, args.playerId)) {
      await ctx.scheduler.runAfter(0, internal.players.continueAccountRestore, args);
    } else {
      await ctx.db.patch(args.playerId, { accountLifecycleToken: undefined });
    }
    return null;
  },
});

export const requestAccountDeletion = mutation({
  args: { confirm: v.literal('HESABIMI SİL') },
  returns: v.object({ requestedAt: v.number(), deadlineAt: v.number() }),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error('Oturum bulunamadı.');
    const player = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', userId)).unique();
    if (!player || player.accountStatus === 'deleted') throw new Error('Oyuncu profili bulunamadı.');
    if (player.deletionRequestedAt) {
      return { requestedAt: player.deletionRequestedAt, deadlineAt: player.deletionDeadlineAt ?? player.deletionRequestedAt + DELETION_GRACE_MS };
    }
    const requestedAt = Date.now();
    const deadlineAt = requestedAt + DELETION_GRACE_MS;
    const moderationOperationToken = crypto.randomUUID();
    await ctx.db.patch(player._id, {
      deletionRequestedAt: requestedAt,
      deletionDeadlineAt: deadlineAt,
      accountStatus: 'deletion_pending',
      accountLifecycleToken: undefined,
      moderationOperationToken,
      pushTokens: undefined,
    });
    await syncDirectoryMembership(ctx, player._id);
    await enqueuePlayerModerationJob(ctx, {
      playerId: player._id,
      kind: 'delete',
      operationToken: moderationOperationToken,
    });
    await ctx.db.insert('accountLifecycleEvents', { playerId: player._id, action: 'deletion_requested', occurredAt: requestedAt, deadlineAt });
    if (await archiveAccountBatch(ctx, player._id, requestedAt, deadlineAt)) {
      await ctx.scheduler.runAfter(0, internal.players.continueAccountArchive, { playerId: player._id, requestedAt, deadlineAt });
    }
    return { requestedAt, deadlineAt };
  },
});

export const restoreAccount = mutation({
  args: { confirm: v.literal('ONAYLIYORUM') },
  returns: v.object({ restored: v.boolean() }),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error('Oturum bulunamadı.');
    const player = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', userId)).unique();
    if (!player || player.accountStatus === 'deleted') throw new Error('Bu hesap kalıcı olarak silinmiş ve geri açılamaz.');
    if (!player.deletionRequestedAt) return { restored: false };
    const deadlineAt = player.deletionDeadlineAt ?? player.deletionRequestedAt + DELETION_GRACE_MS;
    if (Date.now() >= deadlineAt) throw new Error('30 günlük hesap kurtarma süresi sona erdi.');
    const authSessionId = await getAuthSessionId(ctx);
    const authSession = authSessionId ? await ctx.db.get(authSessionId) : null;
    if (!authSession || authSession.userId !== userId || authSession._creationTime <= player.deletionRequestedAt) {
      throw new Error('ACCOUNT_RELOGIN_REQUIRED: Hesabı geri açmak için çıkış yapıp yeniden giriş yapmalısınız.');
    }
    const lifecycleToken = crypto.randomUUID();
    await ctx.db.patch(player._id, { deletionRequestedAt: undefined, deletionDeadlineAt: undefined, accountStatus: 'active', accountLifecycleToken: lifecycleToken, moderationOperationToken: crypto.randomUUID() });
    await syncDirectoryMembership(ctx, player._id);
    if (await restoreVehicleBatch(ctx, player._id)) await ctx.scheduler.runAfter(0, internal.players.continueAccountRestore, { playerId: player._id, lifecycleToken });
    else await ctx.db.patch(player._id, { accountLifecycleToken: undefined });
    await ctx.db.insert('accountLifecycleEvents', { playerId: player._id, action: 'restored', occurredAt: Date.now() });
    return { restored: true };
  },
});

export const processSoftDeletions = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const playersToHardDelete = await ctx.db
      .query('players')
      .withIndex('by_deletionDeadlineAt', (q) => q.gte('deletionDeadlineAt', 0).lt('deletionDeadlineAt', now))
      .take(25);
      
    for (const player of playersToHardDelete) {
      const existingJob = await ctx.db
        .query('accountDeletionJobs')
        .withIndex('by_user', (q) => q.eq('userId', player.userId))
        .order('desc')
        .first();
        
      if (existingJob && existingJob.status !== 'completed') continue;
      
      const tombstoneId = `deleted:${crypto.randomUUID()}`;
      const jobId = await ctx.db.insert('accountDeletionJobs', {
        userId: player.userId,
        playerId: player._id,
        status: 'queued',
        createdAt: now,
        updatedAt: now,
        tombstoneId,
      });
      await ctx.db.insert('accountDeletionTombstones', { tombstoneId, deletedAt: now, transactionsPreserved: false, messagesAnonymized: false, vehiclesArchived: false });
      await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId });
    }
    return playersToHardDelete.length;
  }
});

export const processAccountDeletion = internalMutation({
  args: { jobId: v.id('accountDeletionJobs') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status === 'completed') return true;
    if (job.status === 'failed') return false;
    const playerId = job.playerId;
    const playerIdString = playerId as string | undefined;
    const tombstone = job.tombstoneId ?? `deleted:${job._id}`;
    const deletedName = 'Hesap kaldırıldı';
    const phase = job.phase ?? 'listings';
    const BATCH = 50;
    // Do not anonymize/remove the player while an outstanding buyer, seller,
    // proposer or recipient transaction still needs this id for closure.
    // Legacy deletion jobs without a moderation dependency are upgraded here.
    if (phase === 'listings' && playerId) {
      let moderationJobId = job.moderationJobId;
      if (!moderationJobId) {
        const player = await ctx.db.get(playerId);
        if (player) {
          const operationToken = crypto.randomUUID();
          await ctx.db.patch(player._id, { moderationOperationToken: operationToken });
          moderationJobId = await enqueuePlayerModerationJob(ctx, {
            playerId, kind: 'delete', operationToken,
          });
          await ctx.db.patch(job._id, { moderationJobId, status: 'running', updatedAt: Date.now() });
        }
      }
      const moderationJob = moderationJobId ? await ctx.db.get(moderationJobId) : null;
      if (moderationJob && moderationJob.status !== 'completed') {
        if (moderationJob.status === 'failed' || moderationJob.status === 'cancelled') {
          await ctx.db.patch(job._id, { status: 'failed', lastError: 'Açık işlemler kapatılamadı; hesap silme durduruldu.', updatedAt: Date.now() });
          return false;
        }
        await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId: job._id });
        return false;
      }
    }
    const isRetainedVehiclePhoto = async (storageId: Id<'_storage'>) => {
      const [showcaseVehicle, acquiredVehicle] = await Promise.all([
        ctx.db.query('vehicles')
          .withIndex('by_showcasePhotoStorageId', (q) => q.eq('showcasePhotoStorageId', storageId))
          .first(),
        ctx.db.query('vehicles')
          .withIndex('by_acquisitionPhotoStorageId', (q) => q.eq('acquisitionPhotoStorageId', storageId))
          .first(),
      ]);
      return Boolean(showcaseVehicle || acquiredVehicle);
    };
    const deleteUnclaimedUploadOrQueue = async (storageId: Id<'_storage'>) => {
      if (await isRetainedVehiclePhoto(storageId)) return;
      if (!(await ctx.db.system.get('_storage', storageId))) return;
      try {
        await ctx.storage.delete(storageId);
      } catch {
        const queued = await ctx.db.query('uploadCleanupQueue')
          .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
          .unique();
        if (!queued) await ctx.db.insert('uploadCleanupQueue', { storageId, createdAt: Date.now() });
      }
    };
    const phases = [
      'listings', 'consignedListings', 'vehicleAlbum', 'mediaUploads', 'uploadIntents', 'uploadUsage', 'adminUploadIntents', 'adminUploadUsage', 'vehicles', 'ownershipEvents', 'txBuyer', 'txSeller', 'txGallery', 'wantedBuyer', 'wantedSeller',
      'promotions', 'promotionEntitlements', 'adRewardIntents', 'adRewardTransactions', 'adRewardAllowances', 'favorites', 'priceAlerts', 'weeklyMissionClaims',
      'bpProgress', 'bpEvents', 'bpClaims', 'bpChests',
      'quizAds', 'quizAdRewards', 'quizSessions', 'quizDays', 'wheelAdIntents', 'wheelSpins', 'duelGarageState', 'duelProfiles', 'duelEntries', 'duelVotes', 'duelProgress',
      'dailyRewards', 'notifications', 'pushDeliveries', 'pushRegistrations', 'weeklyStats', 'weeklyRewards', 'brandPositions', 'brandTrades', 'brandWatchlists', 'inspections', 'reports',
      'contentReporter', 'contentSubject', 'offersBuyer', 'offersSeller', 'tradesProposer', 'tradesRecipient', 'threadsP1', 'threadsP2',
      'support', 'dealsGallery', 'dealsSeller', 'buyRequests', 'reviewsReviewer', 'reviewsReviewee',
      'blocksOut', 'blocksIn', 'legacyFollows', 'followsOut', 'followsIn', 'playersScan',
      'contestEntries', 'contestVotes', 'contestResults', 'listingStats', 'rateLimits', 'legal',
      'adminAccessCodes', 'adminWebSessions', 'adminAccessAttempts', 'adminLoginEvents',
      'adminLoginChallenges', 'adminPortalSessions', 'auth', 'final',
    ] as const;
    type Phase = (typeof phases)[number];
    const advance = async () => {
      const next = phases[phases.indexOf(phase as Phase) + 1] ?? 'final';
      await ctx.db.patch(job._id, { status: 'running', phase: next, cursor: undefined, updatedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId: job._id });
      return false;
    };
    const repeat = async (cursor?: string) => {
      await ctx.db.patch(job._id, { status: 'running', phase, cursor, updatedAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId: job._id });
      return false;
    };
    const finishBatch = async (count: number) => count === BATCH ? repeat() : advance();
    if (!playerId || !playerIdString) {
      if (phase !== 'auth' && phase !== 'final') return advance();
    }

    if (phase === 'listings') {
      const docs = await ctx.db.query('listings').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString!)).take(BATCH);
      for (const doc of docs) {
        for (const storageId of doc.mediaStorageIds ?? []) {
          if (!(await isRetainedVehiclePhoto(storageId))) await ctx.storage.delete(storageId);
        }
        await setListingStatus(ctx, doc._id, 'closed');
        await ctx.db.patch(doc._id, { sellerId: tombstone, sellerName: deletedName, description: undefined, sellerDeclaration: undefined, mediaStorageIds: undefined, mediaCount: 0 });
      }
      return finishBatch(docs.length);
    }
    if (phase === 'consignedListings') {
      // The gallery is the public seller, but the retiring player remains the
      // real owner on these closed records until explicitly scrubbed.
      const docs = await ctx.db.query('listings').withIndex('by_consignor', (q) => q.eq('consignedById', playerId!)).take(BATCH);
      for (const doc of docs) {
        await setListingStatus(ctx, doc._id, 'closed');
        for (const storageId of doc.mediaStorageIds ?? []) {
          if (!(await isRetainedVehiclePhoto(storageId))) await ctx.storage.delete(storageId);
        }
        await ctx.db.patch(doc._id, {
          consignedById: undefined,
          listedByGalleryId: undefined,
          commissionRate: undefined,
          consignmentMinimumSalePrice: undefined,
          description: undefined,
          sellerDeclaration: undefined,
          mediaStorageIds: undefined,
          mediaCount: 0,
        });
      }
      return finishBatch(docs.length);
    }
    if (phase === 'vehicleAlbum') {
      const docs = await ctx.db.query('vehicleAlbumEntries')
        .withIndex('by_playerId_and_volumeId', q => q.eq('playerId', playerId!).eq('volumeId', 'road-v1'))
        .take(BATCH);
      for (const doc of docs) {
        if (doc.photoStorageId) {
          const upload = await ctx.db.query('listingMediaUploads')
            .withIndex('by_storage', q => q.eq('storageId', doc.photoStorageId!)).unique();
          // The next phase deletes registered media; handle orphaned album
          // storage here without attempting to delete the same file twice.
          if (!upload) await deleteUnclaimedUploadOrQueue(doc.photoStorageId);
        }
        await ctx.db.delete(doc._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'mediaUploads') {
      const docs = await ctx.db.query('listingMediaUploads').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH);
      for (const doc of docs) {
        if (!(await isRetainedVehiclePhoto(doc.storageId))) await ctx.storage.delete(doc.storageId);
        await ctx.db.delete(doc._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'uploadIntents') {
      const docs = await ctx.db.query('listingUploadIntents').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH);
      for (const doc of docs) {
        // A bound photo may not have reached listingMediaUploads yet. Remove it
        // before dropping the intent that records ownership of the storage object.
        if (doc.storageId && !doc.usedAt) await deleteUnclaimedUploadOrQueue(doc.storageId);
        await ctx.db.delete(doc._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'uploadUsage') {
      const docs = await ctx.db.query('listingUploadUsage').withIndex('by_player_hour', (q) => q.eq('playerId', playerId!)).take(BATCH);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return finishBatch(docs.length);
    }
    if (phase === 'adminUploadIntents') {
      const docs = await ctx.db.query('adminUploadIntents').withIndex('by_adminId_and_expiresAt', (q) => q.eq('adminId', playerId!)).take(BATCH);
      for (const doc of docs) {
        if (doc.storageId && !doc.consumedAt) await deleteUnclaimedUploadOrQueue(doc.storageId);
        await ctx.db.delete(doc._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'adminUploadUsage') {
      const docs = await ctx.db.query('adminUploadUsage').withIndex('by_admin_hour', (q) => q.eq('adminId', playerId!)).take(BATCH);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return finishBatch(docs.length);
    }
    if (phase === 'vehicles') {
      const docs = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', playerIdString!)).take(BATCH);
      for (const doc of docs) {
        const now = Date.now();
        // Sahiplik dönemini olay tablosunda kapat ve arşiv dönemini ekle.
        const transitioned = await recordOwnershipTransition(ctx, {
          vehicle: doc,
          eventKey: `${doc.gameId}:account:${crypto.randomUUID()}`,
          ownerType: 'system',
          ownerId: 'deletion-archive',
          ownerName: deletedName,
          acquiredAt: now,
          acquiredPrice: doc.lastSalePrice ?? 0,
          source: 'account',
        });
        await recordVehicleOwnershipChange(ctx, doc, {
          ownerType: 'system', ownerId: 'deletion-archive', deletionArchiveState: 'pool',
        });
        await ctx.db.patch(doc._id, {
          ownerType: 'system',
          ownerId: 'deletion-archive',
          ownerName: deletedName,
          deletionArchiveState: 'pool',
          deletionArchivedAt: now,
          deletionDeadlineAt: undefined,
          deletionTombstoneId: tombstone,
          eligibleForReplenishment: true,
          ownershipSummaryVersion: 1,
          ownershipEventsVersion: 1,
          // Kalan legacy pencerede silinen oyuncunun kimliğini anonimleştir.
          ownershipHistory: transitioned.map((record) => record.ownerId === playerIdString ? { ...record, ownerId: tombstone, ownerName: deletedName } : record),
        });
        await recordVehicleOwnerTypeChange(ctx, doc.ownerType, 'system');
      }
      return finishBatch(docs.length);
    }
    if (phase === 'ownershipEvents') {
      // Silinen oyuncunun sahiplik olay kayıtlarındaki kimliğini anonimleştir
      // (olay tablosu historyPaged'in kaynağı; PII sızmamalı).
      const events = await ctx.db.query('vehicleOwnershipEvents')
        .withIndex('by_ownerId_and_acquiredAt', (q) => q.eq('ownerId', playerIdString!))
        .take(BATCH);
      for (const ev of events) {
        await ctx.db.patch(ev._id, { ownerId: tombstone, ownerName: deletedName, playerId: undefined });
      }
      return finishBatch(events.length);
    }
    if (phase === 'txBuyer' || phase === 'txSeller' || phase === 'txGallery') {
      const docs = phase === 'txBuyer'
        ? await ctx.db.query('transactions').withIndex('by_buyer', (q) => q.eq('buyerId', playerIdString!)).take(BATCH)
        : phase === 'txSeller'
          ? await ctx.db.query('transactions').withIndex('by_seller', (q) => q.eq('sellerId', playerIdString!)).take(BATCH)
          : await ctx.db.query('transactions').withIndex('by_gallery', (q) => q.eq('galleryId', playerIdString!)).take(BATCH);
      for (const doc of docs) await ctx.db.patch(doc._id, phase === 'txBuyer'
        ? { buyerId: tombstone, buyerName: deletedName }
        : phase === 'txSeller' ? { sellerId: tombstone, sellerName: deletedName } : { galleryId: tombstone });
      return finishBatch(docs.length);
    }
    if (phase === 'wantedBuyer') {
      const request = await ctx.db.query('wantedRequests')
        .withIndex('by_buyer_createdAt', (q) => q.eq('buyerId', playerId!)).first();
      if (!request) return advance();
      // Remove child offers before the request. Repeating on the first indexed
      // request keeps this phase bounded even for long-lived negotiation history.
      const offers = await ctx.db.query('wantedOffers')
        .withIndex('by_request_status', (q) => q.eq('requestId', request._id)).take(BATCH);
      for (const offer of offers) await ctx.db.delete(offer._id);
      if (offers.length > 0) return repeat();
      if (request.status === 'active') {
        const buyer = await ctx.db.get(playerId!);
        if (buyer) {
          const refunded = Math.min(buyer.blockedBalance ?? 0, request.price);
          await patchPlayerWithMetrics(ctx, buyer, {
            balance: buyer.balance + refunded,
            blockedBalance: (buyer.blockedBalance ?? 0) - refunded,
          });
        }
      }
      await ctx.db.delete(request._id);
      return repeat();
    }
    if (phase === 'wantedSeller') {
      const offers = await ctx.db.query('wantedOffers')
        .withIndex('by_seller_createdAt', (q) => q.eq('sellerId', playerId!)).take(BATCH);
      for (const offer of offers) await ctx.db.delete(offer._id);
      return finishBatch(offers.length);
    }
    const deletePhases: Partial<Record<Phase, { table: string; index: string; field: string; value: unknown }>> = playerId ? {
      promotions: { table: 'promotions', index: 'by_player', field: 'playerId', value: playerId },
      promotionEntitlements: { table: 'promotionEntitlements', index: 'by_player_and_status', field: 'playerId', value: playerId },
      adRewardIntents: { table: 'adRewardIntents', index: 'by_player_and_day', field: 'playerId', value: playerId },
      adRewardTransactions: { table: 'adRewardTransactions', index: 'by_player_and_day', field: 'playerId', value: playerId },
      adRewardAllowances: { table: 'adRewardAllowances', index: 'by_player_and_day', field: 'playerId', value: playerId },
      favorites: { table: 'favorites', index: 'by_player', field: 'playerId', value: playerId },
      priceAlerts: { table: 'priceAlerts', index: 'by_player', field: 'playerId', value: playerId },
      weeklyMissionClaims: { table: 'weeklyMissionClaims', index: 'by_player', field: 'playerId', value: playerId },
      bpProgress: { table: 'battlePassProgress', index: 'by_player_season', field: 'playerId', value: playerId },
      bpEvents: { table: 'battlePassXpEvents', index: 'by_player_season', field: 'playerId', value: playerId },
      bpClaims: { table: 'battlePassClaims', index: 'by_player_season_level', field: 'playerId', value: playerId },
      bpChests: { table: 'battlePassChestInventory', index: 'by_player', field: 'playerId', value: playerId },
      quizAds: { table: 'carQuizAdIntents', index: 'by_playerId_and_dayKey_and_targetRun', field: 'playerId', value: playerId },
      quizAdRewards: { table: 'carQuizAdRewards', index: 'by_playerId', field: 'playerId', value: playerId },
      quizSessions: { table: 'carQuizSessions', index: 'by_playerId_and_dayKey', field: 'playerId', value: playerId },
      quizDays: { table: 'carQuizDays', index: 'by_playerId_and_dayKey', field: 'playerId', value: playerId },
      wheelAdIntents: { table: 'dailyWheelAdIntents', index: 'by_player', field: 'playerId', value: playerId },
      wheelSpins: { table: 'dailyWheelSpins', index: 'by_player', field: 'playerId', value: playerId },
      duelGarageState: { table: 'dailyDuelGarageState', index: 'by_player', field: 'playerId', value: playerId },
      duelProfiles: { table: 'dailyDuelProfiles', index: 'by_player', field: 'playerId', value: playerId },
      duelEntries: { table: 'dailyDuelEntries', index: 'by_player_day', field: 'playerId', value: playerId },
      duelVotes: { table: 'dailyDuelVotes', index: 'by_voter_day', field: 'voterId', value: playerId },
      duelProgress: { table: 'dailyDuelVoteProgress', index: 'by_player_day', field: 'playerId', value: playerId },
      // Shared matches retain the anonymized player id for the opponent's history.
      dailyRewards: { table: 'dailyRewards', index: 'by_player', field: 'playerId', value: playerId },
      notifications: { table: 'notifications', index: 'by_player', field: 'playerId', value: playerId },
      pushDeliveries: { table: 'pushDeliveries', index: 'by_player', field: 'playerId', value: playerId },
      pushRegistrations: { table: 'pushTokenRegistrations', index: 'by_player', field: 'playerId', value: playerId },
      weeklyStats: { table: 'weeklyLeaderboardStats', index: 'by_playerId', field: 'playerId', value: playerId },
      weeklyRewards: { table: 'weeklyLeaderboardRewards', index: 'by_playerId_and_weekKey', field: 'playerId', value: playerId },
      brandPositions: { table: 'brandPositions', index: 'by_player', field: 'playerId', value: playerId },
      brandTrades: { table: 'brandTrades', index: 'by_player_createdAt', field: 'playerId', value: playerId },
      brandWatchlists: { table: 'brandWatchlists', index: 'by_player', field: 'playerId', value: playerId },
      inspections: { table: 'inspections', index: 'by_requester', field: 'requestedBy', value: playerId },
      reports: { table: 'reports', index: 'by_reporter', field: 'reporterId', value: playerId },
      contentReporter: { table: 'contentReports', index: 'by_reporter', field: 'reporterId', value: playerId },
      contentSubject: { table: 'contentReports', index: 'by_subject', field: 'targetPlayerId', value: playerId },
      offersBuyer: { table: 'offers', index: 'by_buyer', field: 'buyerId', value: playerId },
      offersSeller: { table: 'offers', index: 'by_seller', field: 'sellerId', value: playerIdString },
      tradesProposer: { table: 'tradeOffers', index: 'by_proposer_updatedAt', field: 'proposerId', value: playerId },
      tradesRecipient: { table: 'tradeOffers', index: 'by_recipient_updatedAt', field: 'recipientId', value: playerId },
      dealsGallery: { table: 'galleryDeals', index: 'by_gallery', field: 'galleryOwnerId', value: playerId },
      dealsSeller: { table: 'galleryDeals', index: 'by_seller', field: 'sellerId', value: playerId },
      buyRequests: { table: 'buyRequests', index: 'by_gallery', field: 'galleryOwnerId', value: playerId },
      blocksOut: { table: 'playerBlocks', index: 'by_blocker', field: 'blockerId', value: playerId },
      blocksIn: { table: 'playerBlocks', index: 'by_blocked', field: 'blockedId', value: playerId },
      contestVotes: { table: 'contestVotes', index: 'by_voter', field: 'voterId', value: playerId },
    } : {};
    const deletion = deletePhases[phase as Phase];
    if (deletion) {
      const db = ctx.db as any;
      const docs = await db.query(deletion.table).withIndex(deletion.index, (q: any) => q.eq(deletion.field, deletion.value)).take(BATCH);
      for (const doc of docs) {
        if (phase === 'favorites') await adjustListingFavoriteCount(ctx, doc.listingGameId, -1);
        await ctx.db.delete(doc._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'threadsP1' || phase === 'threadsP2') {
      const docs = phase === 'threadsP1'
        ? await ctx.db.query('messageThreads').withIndex('by_p1_updatedAt', (q) => q.eq('participant1Id', playerIdString!)).take(BATCH)
        : await ctx.db.query('messageThreads').withIndex('by_p2_updatedAt', (q) => q.eq('participant2Id', playerIdString!)).take(BATCH);
      for (const doc of docs) {
        const isP1 = phase === 'threadsP1';
        await ctx.db.patch(doc._id, {
          ...(isP1 ? { participant1Id: tombstone, participant1Name: deletedName } : { participant2Id: tombstone, participant2Name: deletedName }),
          hiddenForIds: doc.hiddenForIds?.map((id) => id === playerIdString ? tombstone : id),
          messages: doc.messages.map((message) => message.senderId === playerIdString
            ? { ...message, senderId: tombstone, senderName: deletedName, readByIds: message.readByIds.map((id) => id === playerIdString ? tombstone : id) }
            : { ...message, readByIds: message.readByIds.map((id) => id === playerIdString ? tombstone : id) }),
        });
      }
      return finishBatch(docs.length);
    }
    if (phase === 'support') {
      const thread = await ctx.db.query('supportThreads').withIndex('by_player', (q) => q.eq('playerId', playerId!)).first();
      if (!thread) return advance();
      const messages = await ctx.db.query('supportMessages').withIndex('by_thread', (q) => q.eq('threadId', thread._id)).take(BATCH);
      for (const message of messages) await ctx.db.delete(message._id);
      if (messages.length < BATCH) await ctx.db.delete(thread._id);
      return repeat();
    }
    if (phase === 'reviewsReviewer' || phase === 'reviewsReviewee') {
      const docs = phase === 'reviewsReviewer'
        ? await ctx.db.query('reviews').withIndex('by_reviewer', (q) => q.eq('reviewerId', playerId!)).take(BATCH)
        : await ctx.db.query('reviews').withIndex('by_reviewee', (q) => q.eq('revieweeId', playerId!)).take(BATCH);
      for (const doc of docs) {
        await ctx.db.delete(doc._id);
        if (doc.revieweeId !== playerId) {
          const reviewee = await ctx.db.get(doc.revieweeId);
          if (reviewee) {
            const previousCount = Math.max(0, reviewee.reputationReviewCount);
            const nextCount = Math.max(0, previousCount - 1);
            const nextRating = nextCount > 0
              ? Math.max(0, Math.min(5, ((reviewee.reputationRating * previousCount) - doc.rating) / nextCount))
              : 0;
            await ctx.db.patch(reviewee._id, {
              reputationReviewCount: nextCount,
              reputationRating: Math.round(nextRating * 10) / 10,
            });
          }
        }
      }
      return finishBatch(docs.length);
    }
    if (phase === 'legacyFollows') {
      const player = await ctx.db.get(playerId!);
      for (const followedId of player?.followingPlayerIds ?? []) {
        const edge = await ctx.db.query('playerFollows').withIndex('by_pair', q => q.eq('followerId', playerId!).eq('followedId', followedId)).unique();
        if (edge) continue; // followsOut owns the decrement for migrated relationships.
        const followed = await ctx.db.get(followedId);
        if (followed) await ctx.db.patch(followed._id, { followerCount: Math.max(0, followed.followerCount - 1) });
      }
      return advance();
    }
    if (phase === 'followsOut' || phase === 'followsIn') {
      const docs = phase === 'followsOut'
        ? await ctx.db.query('playerFollows').withIndex('by_follower', (q) => q.eq('followerId', playerId!)).take(BATCH)
        : await ctx.db.query('playerFollows').withIndex('by_followed', (q) => q.eq('followedId', playerId!)).take(BATCH);
      for (const follow of docs) {
        if (phase === 'followsOut') {
          const followed = await ctx.db.get(follow.followedId);
          if (followed) await ctx.db.patch(followed._id, { followerCount: Math.max(0, followed.followerCount - 1) });
        }
        await ctx.db.delete(follow._id);
      }
      return finishBatch(docs.length);
    }
    if (phase === 'playersScan' || phase === 'listingStats' || phase === 'rateLimits') {
      const db = ctx.db as any;
      const table = phase === 'playersScan' ? 'players' : phase === 'listingStats' ? 'listingStats' : 'rateLimits';
      const page = await db.query(table).paginate({ cursor: job.cursor ?? null, numItems: 100 });
      for (const doc of page.page) {
        if (phase === 'playersScan' && doc._id !== playerId && doc.followingPlayerIds.includes(playerId)) await ctx.db.patch(doc._id, { followingPlayerIds: doc.followingPlayerIds.filter((id: Id<'players'>) => id !== playerId) });
        if (phase === 'listingStats' && doc.recentViewerIds?.includes(playerId)) await ctx.db.patch(doc._id, { recentViewerIds: doc.recentViewerIds.filter((id: Id<'players'>) => id !== playerId) });
        if (phase === 'rateLimits' && doc.key.startsWith(`${playerIdString}:`)) await ctx.db.delete(doc._id);
      }
      return page.isDone ? advance() : repeat(page.continueCursor);
    }
    if (phase === 'contestEntries') {
      const entry = await ctx.db.query('contestEntries').withIndex('by_player', (q) => q.eq('playerId', playerId!)).first();
      if (!entry) return advance();
      const votes = await ctx.db.query('contestVotes').withIndex('by_entryId', (q) => q.eq('entryId', entry._id)).take(BATCH);
      for (const vote of votes) await ctx.db.delete(vote._id);
      if (votes.length < BATCH) await ctx.db.delete(entry._id);
      return repeat();
    }
    if (phase === 'contestResults') {
      const docs = await ctx.db.query('contestResults').withIndex('by_winner', (q) => q.eq('winnerPlayerId', playerId!)).take(BATCH);
      for (const doc of docs) await ctx.db.patch(doc._id, { winnerName: deletedName, galleryName: deletedName, winnerPlayerId: undefined });
      return finishBatch(docs.length);
    }
    if (phase === 'legal') {
      const docs = await ctx.db.query('legalAcceptances').withIndex('by_user', (q) => q.eq('userId', job.userId)).take(BATCH);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return finishBatch(docs.length);
    }
    if (phase === 'adminAccessCodes' || phase === 'adminWebSessions' || phase === 'adminAccessAttempts'
      || phase === 'adminLoginEvents' || phase === 'adminLoginChallenges') {
      const docs = phase === 'adminAccessCodes'
        ? await ctx.db.query('adminAccessCodes').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH)
        : phase === 'adminWebSessions'
          ? await ctx.db.query('adminWebSessions').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH)
          : phase === 'adminAccessAttempts'
            ? await ctx.db.query('adminAccessAttempts').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH)
            : phase === 'adminLoginEvents'
              ? await ctx.db.query('adminLoginEvents').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH)
              : await ctx.db.query('adminLoginContextChallenges').withIndex('by_player', (q) => q.eq('playerId', playerId!)).take(BATCH);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return finishBatch(docs.length);
    }
    if (phase === 'adminPortalSessions') {
      const docs = await ctx.db.query('adminPortalAuthSessions').withIndex('by_user', (q) => q.eq('userId', job.userId)).take(BATCH);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return finishBatch(docs.length);
    }
    if (phase === 'auth') {
      const session = job.authSessionId
        ? await ctx.db.get(job.authSessionId)
        : await ctx.db.query('authSessions').withIndex('userId', (q) => q.eq('userId', job.userId)).first();
      if (session) {
        if (!job.authSessionId) {
          await ctx.db.patch(job._id, { authSessionId: session._id, cursor: undefined, updatedAt: Date.now() });
          return repeat();
        }
        const tokens = await ctx.db.query('authRefreshTokens').withIndex('sessionId', (q) => q.eq('sessionId', session._id)).take(100);
        for (const token of tokens) await ctx.db.delete(token._id);
        if (tokens.length > 0) return repeat(job.cursor);
        const verifiers = await ctx.db.query('authVerifiers').paginate({ cursor: job.cursor ?? null, numItems: BATCH });
        for (const verifier of verifiers.page) if (verifier.sessionId === session._id) await ctx.db.delete(verifier._id);
        if (verifiers.isDone) {
          await ctx.db.delete(session._id);
          await ctx.db.patch(job._id, { authSessionId: undefined, cursor: undefined, updatedAt: Date.now() });
          return repeat();
        }
        return repeat(verifiers.continueCursor);
      }
      if (job.authSessionId) await ctx.db.patch(job._id, { authSessionId: undefined, cursor: undefined, updatedAt: Date.now() });
      const account = await ctx.db.query('authAccounts').withIndex('userIdAndProvider', (q) => q.eq('userId', job.userId)).first();
      if (account) {
        const codes = await ctx.db.query('authVerificationCodes').withIndex('accountId', (q) => q.eq('accountId', account._id)).take(100);
        for (const code of codes) await ctx.db.delete(code._id);
        if (codes.length < 100) await ctx.db.delete(account._id);
        return repeat();
      }
      return advance();
    }
    if (phase === 'final') {
      const completedAt = Date.now();
      const existingTombstone = await ctx.db.query('accountDeletionTombstones').withIndex('by_tombstoneId', (q) => q.eq('tombstoneId', tombstone)).unique();
      if (existingTombstone) await ctx.db.patch(existingTombstone._id, { deletedAt: completedAt, transactionsPreserved: true, messagesAnonymized: true, vehiclesArchived: true });
      else await ctx.db.insert('accountDeletionTombstones', { tombstoneId: tombstone, deletedAt: completedAt, transactionsPreserved: true, messagesAnonymized: true, vehiclesArchived: true });
      if (playerId) {
        const player = await ctx.db.get(playerId);
        if (player) {
          await patchPlayerWithMetrics(ctx, player, {
            role: 'player', accountStatus: 'deleted', deletionRequestedAt: undefined, deletionDeadlineAt: undefined, accountLifecycleToken: undefined,
            displayName: deletedName, username: `deleted-${String(playerId).slice(-12)}`, avatarInitials: 'HK', avatarStyle: 'driver', unlockedAvatarStyles: [], city: '',
            directorySearchText: directorySearchText({ displayName: deletedName, username: `deleted-${String(playerId).slice(-12)}`, city: '', gallery: undefined }),
            gallerySearchText: '',
            balance: 0, blockedBalance: 0, reputationRating: 0, reputationReviewCount: 0, followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: [],
            equippedBadgeId: undefined, temporaryBadgeId: undefined, temporaryBadgeExpiresAt: undefined, showcaseVehicleIds: [], pushTokens: undefined, iapAccountToken: undefined,
            gallery: undefined, garageContestAwards: undefined, xpEvents: undefined, banReason: undefined, bannedUntil: undefined, banPermanent: undefined,
            moderationOperationToken: undefined,
          });
          await syncDirectoryMembership(ctx, player._id);
          if (player.gallery) await adjustSystemMetrics(ctx, { totalGalleries: -1 });
          await ctx.db.insert('accountLifecycleEvents', { playerId, action: 'permanently_deleted', occurredAt: completedAt });
        }
      }
      if (await ctx.db.get(job.userId)) await ctx.db.delete(job.userId);
      await ctx.db.patch(job._id, { status: 'completed', phase: 'final', cursor: undefined, updatedAt: completedAt, completedAt, tombstoneId: tombstone });
      return true;
    }
    return advance();
  },
});

// Scheduler zinciri deployment/restart sırasında kesilirse yarım kalan kalıcı
// silme işlerini aynı fazdan yeniden başlatır. Her faz idempotenttir.
export const recoverStaleAccountDeletionJobs = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    const [queued, running] = await Promise.all([
      ctx.db.query('accountDeletionJobs').withIndex('by_status', (q) => q.eq('status', 'queued')).take(25),
      ctx.db.query('accountDeletionJobs').withIndex('by_status', (q) => q.eq('status', 'running')).take(25),
    ]);
    let recovered = 0;
    for (const job of [...queued, ...running]) {
      if (job.updatedAt > cutoff) continue;
      const retryCount = (job.retryCount ?? 0) + 1;
      if (retryCount > 5) {
        await ctx.db.patch(job._id, {
          status: 'failed',
          retryCount,
          lastError: 'Hesap silme işi art arda tamamlanamadı.',
          updatedAt: Date.now(),
        });
        continue;
      }
      await ctx.db.patch(job._id, {
        status: 'queued',
        retryCount,
        lastError: 'Kesilen hesap silme işi kaldığı fazdan yeniden başlatıldı.',
        updatedAt: Date.now(),
      });
      await ctx.scheduler.runAfter(0, internal.players.processAccountDeletion, { jobId: job._id });
      recovered += 1;
    }
    return recovered;
  },
});

// Eski/yarım kalmış profillerde mevcut istatistiklerden hak edilen başarımları geriye dönük açar.
export const syncAchievements = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkAchievements(ctx, player._id);
    const firstCollectible = await firstOwnedCollectibleVehicle(ctx, player._id);
    const specialUnlocks = firstCollectible ? ['collector', `vehicle:${firstCollectible.gameId}`] : [];
    const adminUnlocks = isAdminRole(player.role) ? ['admin'] : [];
    const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], specialUnlocks, adminUnlocks);
    const avatarStyle = unlockedAvatarStyles.includes((player.avatarStyle ?? 'driver') as any) ? (player.avatarStyle ?? 'driver') : 'driver';
    if (unlockedAvatarStyles.length !== (player.unlockedAvatarStyles ?? []).length || avatarStyle !== player.avatarStyle) await ctx.db.patch(player._id, { unlockedAvatarStyles, avatarStyle });
    await ctx.scheduler.runAfter(0, internal.players.syncCollectibleAvatarUnlocksBatch, { playerId: player._id, cursor: null });
    return null;
  },
});

// Eski/import edilmiş profillerde araç-avatar haklarını küçük sayfalarla
// kalıcı profile taşır. Zincir kesilirse bir sonraki giriş baştan, idempotent
// biçimde devam eder; tek transaction hiçbir zaman bütün garajı okumaz.
export const syncCollectibleAvatarUnlocksBatch = internalMutation({
  args: { playerId: v.id('players'), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player || player.accountStatus === 'deleted') return null;
    const result = await ctx.db
      .query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
      .paginate({ cursor: args.cursor, numItems: 50 });
    const earned = result.page
      .filter((vehicle) => vehicle.rarity !== 'standard')
      .flatMap((vehicle) => ['collector', `vehicle:${vehicle.gameId}`]);
    if (earned.length > 0) {
      const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, earned);
      if (unlockedAvatarStyles.length !== (player.unlockedAvatarStyles ?? []).length) {
        await ctx.db.patch(player._id, { unlockedAvatarStyles });
      }
    }
    if (!result.isDone) {
      await ctx.scheduler.runAfter(0, internal.players.syncCollectibleAvatarUnlocksBatch, {
        playerId: player._id,
        cursor: result.continueCursor,
      });
    }
    return null;
  },
});

function initialsOf(name: string) {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toLocaleUpperCase('tr-TR') ?? '')
      .join('') || 'SA'
  );
}

// İlk giriş sonrası profil oluşturur (idempotent). displayName zorunlu.
export const ensureProfile = mutation({
  args: {
    displayName: v.string(),
    city: v.optional(v.string()),
    locale: v.literal('tr'),
    termsAccepted: v.boolean(),
    privacyNoticeAcknowledged: v.boolean(),
    avatarStyle: v.optional(v.string()),
  },
  returns: v.id('players'),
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
    const displayNameError = displayNamePolicyError(displayName);
    if (displayNameError) throw new Error(displayNameError);
    const username = normalizeUsername(authUser?.email ?? '');
    const usernameError = usernameRegistrationError(username);
    if (usernameError || isSystemUsername(username)) throw new Error('Oturumdaki kullanıcı adı geçersiz.');
    const taken = await ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', username)).unique();
    if (taken) throw new Error('Bu kullanıcı adı başka bir hesaba ait.');

    const level = levelFromXp(0);
    const city = canonicalCity(args.city ?? '').slice(0, 40) || 'İstanbul';
    const playerId = await ctx.db.insert('players', {
      userId,
      role: 'player',
      displayName,
      username,
      directorySearchText: directorySearchText({ displayName, username, city, gallery: undefined }),
      gallerySearchText: '',
      avatarInitials: initialsOf(displayName),
      avatarStyle: 'driver',
      unlockedAvatarStyles: ['driver'],
      city,
      balance: STARTING_BALANCE,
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
      tutorialVersion: TUTORIAL_VERSION,
      tutorialCompletedSteps: [],
      createdAt: Date.now(),
    });
    const insertedPlayer = await ctx.db.get(playerId);
    if (insertedPlayer) await recordNewPlayerMetrics(ctx, insertedPlayer);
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
  args: { locale: v.literal('tr') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await ctx.db.patch(player._id, { locale: args.locale });
    return null;
  },
});

export const acknowledgeFeatureUnlocks = mutation({
  args: { unlockIds: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const eligibleIds = new Set<string>(eligibleFeatureUnlocks(player.level).map((unlock) => unlock.id));
    effectiveFrameUnlocks(player.level, player.role, player.unlockedProfileFrames, Boolean(player.gallery))
      .filter((frame) => frame !== 'standard' && frame !== 'admin')
      .forEach((frame) => eligibleIds.add(`frame:${frame}`));
    const everChampion = (player.garageContestAwards ?? []).some((award) => award.rank === 1);
    const activeTemporaryBadge = player.temporaryBadgeExpiresAt && player.temporaryBadgeExpiresAt > Date.now()
      ? player.temporaryBadgeId
      : undefined;
    earnedBadgeIds(player.achievements.map((achievement) => achievement.id), everChampion, activeTemporaryBadge, isAdminRole(player.role))
      .forEach((badgeId) => eligibleIds.add(`badge:${badgeId}`));
    const requested = args.unlockIds.filter((id) => (isFeatureUnlockId(id) || id.startsWith('frame:') || id.startsWith('badge:')) && eligibleIds.has(id));
    const acknowledged = [...new Set([...(player.acknowledgedFeatureUnlocks ?? []), ...requested])];
    if (acknowledged.length !== (player.acknowledgedFeatureUnlocks ?? []).length) {
      await ctx.db.patch(player._id, { acknowledgedFeatureUnlocks: acknowledged });
    }
    return acknowledged;
  },
});

// Password sağlayıcısının hesap kimliği (uygulamada kullanıcı adı).
// giriş yapmak istediğinde istemci önce bunu çağırır, dönen e-postayla oturum açar.
export const currentPasswordIdentifier = internalQuery({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user || !user.email) return null;
    
    // Check if the user actually has a 'password' provider account
    const account = await ctx.db.query('authAccounts')
      .withIndex('userIdAndProvider', (q) => q.eq('userId', userId).eq('provider', 'password'))
      .unique();
      
    if (!account) return null;
    return user.email;
  },
});

// Şifre değiştirme: mevcut şifre doğrulanır, sonra yenisi yazılır. Convex Auth'un
// hesap yardımcıları ActionCtx gerektirdiği için action'dır. Oturum geçerli kalır.
export const changePassword = action({
  args: { currentPassword: v.string(), newPassword: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true) }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args) => {
    const passwordError = changePasswordPolicyError(args.currentPassword, args.newPassword);
    if (passwordError) return { ok: false as const, error: passwordError };
    const identifier = await ctx.runQuery(internal.players.currentPasswordIdentifier, {});
    if (!identifier) return { ok: false as const, error: 'Oturum bulunamadı.' };
    // Mevcut şifreyi doğrula (yanlışsa retrieveAccount fırlatır).
    try {
      await retrieveAccount(ctx, { provider: 'password', account: { id: identifier, secret: args.currentPassword } });
    } catch {
      return { ok: false as const, error: 'Mevcut şifre yanlış.' };
    }
    await modifyAccountCredentials(ctx, { provider: 'password', account: { id: identifier, secret: args.newPassword } });
    return { ok: true as const };
  },
});

export const completeTutorialStep = mutation({
  args: { stepId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.tutorialVersion === undefined) return null;
    const stepId = args.stepId.trim().slice(0, 80);
    if (!stepId || stepId === 'onboarding.publish') return null;
    const completed = player.tutorialCompletedSteps ?? [];
    if (completed.includes(stepId)) return null;
    await ctx.db.patch(player._id, { tutorialCompletedSteps: [...completed, stepId].slice(-100) });
    return null;
  },
});

// İlk açılışta verilen rehber tercihini tek işlemde kaydeder. Böylece istemci
// birden fazla ağ isteğini beklerken dokunmaları engellemek zorunda kalmaz.
export const setTutorialMode = mutation({
  args: { mode: v.union(v.literal('guided'), v.literal('skipped')) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await ctx.db.patch(player._id, {
      tutorialVersion: TUTORIAL_VERSION,
      tutorialCompletedSteps: [args.mode === 'guided' ? TUTORIAL_CHOICE.guided : TUTORIAL_CHOICE.skipped],
    });
    return null;
  },
});

// Rehberi baştan başlatır: tamamlanan adımları temizler ve tutorial'ı aktif eder.
// Oyuncu kendi hesabında ilk-ziyaret rehberini yeniden görmek için kullanır.
export const resetTutorial = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await ctx.db.patch(player._id, { tutorialVersion: TUTORIAL_VERSION, tutorialCompletedSteps: [] });
    return null;
  },
});

export const updateProfile = mutation({
  args: { displayName: v.string(), username: v.string(), city: v.string(), avatarStyle: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const displayName = args.displayName.trim().slice(0, 30);
    const displayNameError = displayNamePolicyError(displayName);
    if (displayNameError) throw new Error(displayNameError);
    const username = normalizeUsername(args.username);
    const usernameError = usernameRegistrationError(username);
    if (usernameError) throw new Error(usernameError);
    if (isSystemUsername(username)) throw new Error('Bu kullanıcı adı kullanılamaz.');
    const usernameOwner = await ctx.db.query('players').withIndex('by_username', (q) => q.eq('username', username)).unique();
    if (usernameOwner && usernameOwner._id !== player._id) throw new Error('Bu kullanıcı adı daha önce alınmış.');
    if (username !== player.username) {
      const account = await ctx.db
        .query('authAccounts')
        .withIndex('userIdAndProvider', (q) => q.eq('userId', player.userId).eq('provider', 'password'))
        .unique();
      if (account) {
        const identifierOwner = await ctx.db
          .query('authAccounts')
          .withIndex('providerAndAccountId', (q) => q.eq('provider', 'password').eq('providerAccountId', username))
          .unique();
        if (identifierOwner && identifierOwner._id !== account._id) throw new Error('Bu kullanıcı adı daha önce alınmış.');
        await ctx.db.patch(account._id, { providerAccountId: username, emailVerified: undefined });
        await ctx.db.patch(player.userId, { email: username, emailVerificationTime: undefined });
      }
    }
    const adminUnlocks = isAdminRole(player.role) ? ['admin'] : [];
    const requestedAvatar = args.avatarStyle ?? player.avatarStyle ?? 'driver';
    const collectibleUnlocks = await collectibleAvatarUnlocksForRequest(ctx, player._id, requestedAvatar);
    const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), player.gallery ? ['dealer'] : [], collectibleUnlocks, adminUnlocks);
    if (!isAvatarStyle(requestedAvatar) || !unlockedAvatarStyles.includes(requestedAvatar)) throw new Error('Bu avatarın kilidi henüz açılmadı.');
    const city = canonicalCity(args.city).slice(0, 40) || canonicalCity(player.city);
    await ctx.db.patch(player._id, {
      displayName,
      username,
      city,
      directorySearchText: directorySearchText({ displayName, username, city, gallery: player.gallery }),
      gallerySearchText: gallerySearchText({ displayName, username, city, gallery: player.gallery }),
      avatarInitials: initialsOf(displayName),
      avatarStyle: requestedAvatar,
      unlockedAvatarStyles,
    });
    return null;
  },
});

// Yalnızca avatarı değiştirir (selectFrame gibi). updateProfile'dan ayrıdır ki avatar
// seçimi ad/kullanıcı adı/şehir doğrulamasına takılmasın. Yalnızca kilidin açık olduğunu doğrular.
export const selectAvatar = mutation({
  args: { avatarStyle: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const collectibleUnlocks = await collectibleAvatarUnlocksForRequest(ctx, player._id, args.avatarStyle);
    const unlockedAvatarStyles = mergeAvatarUnlocks(
      player.unlockedAvatarStyles,
      unlockedAvatarsForLevel(player.level),
      player.gallery ? ['dealer'] : [],
      collectibleUnlocks,
      isAdminRole(player.role) ? ['admin'] : [],
    );
    const requested = args.avatarStyle;
    if (!isAvatarStyle(requested) || !unlockedAvatarStyles.includes(requested)) {
      throw new Error('Bu avatarın kilidi henüz açılmadı.');
    }
    await ctx.db.patch(player._id, { avatarStyle: requested, unlockedAvatarStyles });
    return null;
  },
});

export const toggleShowcase = mutation({
  args: { vehicleGameId: v.string(), selected: v.optional(v.boolean()) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const owns = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!owns || owns.ownerType !== 'player' || owns.ownerId !== player._id || owns.deletionArchiveState) throw new Error('Yalnızca sahip olduğunuz aracı vitrine koyabilirsiniz.');
    const selected = player.showcaseVehicleIds.includes(args.vehicleGameId);
    if (args.selected !== undefined && args.selected === selected) return selected;
    await setGalleryPlacement(ctx, player, owns, selected ? 'none' : 'showcase');
    if (!selected) await checkAchievements(ctx, player._id);
    return !selected;
  },
});

export const placeGalleryVehicle = mutation({
  args: { vehicleGameId: v.string(), destination: v.union(v.literal('showcase'), v.literal('garage'), v.literal('none')) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', args.vehicleGameId)).unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    await setGalleryPlacement(ctx, player, vehicle, args.destination);
    if (args.destination === 'showcase') await checkAchievements(ctx, player._id);
    return null;
  },
});

export const galleryPlacement = query({
  args: {},
  returns: v.object({ showcaseVehicleIds: v.array(v.string()), garageVehicleId: v.union(v.string(), v.null()) }),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    return { showcaseVehicleIds: clampShowcaseVehicleIds(player.showcaseVehicleIds), garageVehicleId: player.gallery?.garageVehicleId ?? null };
  },
});

// Vitrin slotu kapasitesi (parayla artırılabilir).
export const showcaseCapacity = query({
  args: {},
  returns: v.union(v.null(), v.object({ used: v.number(), limit: v.number(), extra: v.number() })),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    return {
      used: clampShowcaseVehicleIds(player.showcaseVehicleIds).length,
      limit: MAX_SHOWCASE_VEHICLES,
      extra: 0,
    };
  },
});

// Eski tier/slot düzeninden kalan 3'ten büyük vitrinleri küçük partilerle düzeltir.
export const trimShowcases = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ trimmed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query('players').paginate({ cursor: args.cursor ?? null, numItems: 100 });
    let trimmed = 0;
    for (const player of page.page) {
      const next = clampShowcaseVehicleIds(player.showcaseVehicleIds);
      if (next.length !== player.showcaseVehicleIds.length) {
        await ctx.db.patch(player._id, { showcaseVehicleIds: next });
        trimmed += 1;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.players.trimShowcases, { cursor: page.continueCursor });
    return { trimmed, completed: page.isDone };
  },
});


export const toggleFollow = mutation({
  args: { targetPlayerId: v.id('players') },
  returns: v.boolean(),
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
    const relation = await ctx.db.query('playerFollows').withIndex('by_pair', (q) => q.eq('followerId', player._id).eq('followedId', target._id)).unique();
    const following = Boolean(relation) || player.followingPlayerIds.includes(args.targetPlayerId);
    if (relation) await ctx.db.delete(relation._id);
    else if (!following) await ctx.db.insert('playerFollows', { followerId: player._id, followedId: target._id, createdAt: Date.now() });
    // Geçiş önbelleği eski istemciler için sınırlı tutulur; asıl kaynak playerFollows tablosudur.
    await ctx.db.patch(player._id, {
      followingPlayerIds: following
        ? player.followingPlayerIds.filter((id) => id !== args.targetPlayerId)
        : player.followingPlayerIds.length < DIRECTORY_LIMIT
          ? [...player.followingPlayerIds, args.targetPlayerId]
          : player.followingPlayerIds,
    });
    await ctx.db.patch(target._id, { followerCount: Math.max(0, target.followerCount + (following ? -1 : 1)) });
    return !following;
  },
});

export const toggleBlock = mutation({
  args: { targetPlayerId: v.id('players') },
  returns: v.boolean(),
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
    const playerFollow = await ctx.db.query('playerFollows').withIndex('by_pair', (q) => q.eq('followerId', player._id).eq('followedId', target._id)).unique();
    const targetFollow = await ctx.db.query('playerFollows').withIndex('by_pair', (q) => q.eq('followerId', target._id).eq('followedId', player._id)).unique();
    const playerFollowedTarget = Boolean(playerFollow) || player.followingPlayerIds.includes(target._id);
    const targetFollowedPlayer = Boolean(targetFollow) || target.followingPlayerIds.includes(player._id);
    if (playerFollowedTarget) {
      if (playerFollow) await ctx.db.delete(playerFollow._id);
      await ctx.db.patch(player._id, { followingPlayerIds: player.followingPlayerIds.filter((id) => id !== target._id) });
      await ctx.db.patch(target._id, { followerCount: Math.max(0, target.followerCount - 1) });
    }
    if (targetFollowedPlayer) {
      if (targetFollow) await ctx.db.delete(targetFollow._id);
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
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const unlockedProfileFrames = effectiveFrameUnlocks(player.level, player.role, player.unlockedProfileFrames, Boolean(player.gallery));
    if (!unlockedProfileFrames.includes(args.frame)) throw new Error('Bu çerçeve henüz açılmadı.');
    await ctx.db.patch(player._id, { profileFrame: args.frame as any, unlockedProfileFrames });
    return null;
  },
});

// Profilde gösterilecek rozeti seçer (boş string = rozeti kaldır). Yalnızca kazanılan
// rozet takılabilir (data/badges.ts kurallarına göre doğrulanır).
export const selectBadge = mutation({
  args: { badgeId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const badgeId = args.badgeId.trim();
    if (!badgeId) {
      await ctx.db.patch(player._id, { equippedBadgeId: undefined });
      return null;
    }
    const everChampion = (player.garageContestAwards ?? []).some((award) => award.rank === 1);
    const activeTemporaryBadge = player.temporaryBadgeExpiresAt && player.temporaryBadgeExpiresAt > Date.now()
      ? player.temporaryBadgeId
      : undefined;
    const earned = earnedBadgeIds(player.achievements.map((a) => a.id), everChampion, activeTemporaryBadge, isAdminRole(player.role));
    if (!earned.includes(badgeId)) throw new Error('Bu rozet henüz açılmadı.');
    await ctx.db.patch(player._id, { equippedBadgeId: badgeId });
    return null;
  },
});

export const createGallery = mutation({
  args: { name: v.string(), description: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.gallery) return null;
    if (player.level < GALLERY_CREATION_MIN_LEVEL) throw new Error(`Galeri kurmak için Seviye ${GALLERY_CREATION_MIN_LEVEL} olmalısınız.`);
    if (player.successfulSaleCount < GALLERY_CREATION_MIN_SALES) throw new Error(`Galeri kurmak için ${GALLERY_CREATION_MIN_SALES} tamamlanmış satış gerekir.`);
    const name = args.name.trim();
    if (name.length < 3 || name.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
    if (availableBalance(player) < GALLERY_COST) throw new Error(`Galeri kurmak için ${new Intl.NumberFormat('tr-TR').format(GALLERY_COST)} ₺ kullanılabilir bakiye gerekir.`);
    await patchPlayerWithMetrics(ctx, player, {
      balance: player.balance - GALLERY_COST,
      unlockedAvatarStyles: mergeAvatarUnlocks(player.unlockedAvatarStyles, unlockedAvatarsForLevel(player.level), ['dealer']),
      unlockedProfileFrames: effectiveFrameUnlocks(player.level, player.role, player.unlockedProfileFrames, true),
      gallery: {
        ...newGalleryProgression(player.successfulSaleCount),
        id: `gallery-${player._id}`,
        name,
        slug: slugify(name),
        description: args.description.trim().slice(0, 120),
        foundedAt: Date.now(),
        theme: args.theme,
        plateText: args.plateText?.trim() || name.substring(0, 8).toUpperCase(),
        logoText: args.logoText?.trim().slice(0, 2).toLocaleUpperCase('tr-TR') || 'SA',
        ownedCustomizationIds: [],
        equippedCustomizationIds: [],
      },
      directorySearchText: directorySearchText({ ...player, gallery: { name } }),
      gallerySearchText: gallerySearchText({ ...player, gallery: { name } }),
    });
    await recordGalleryCreated(ctx, player._id);
    // Galerisiz dönemde açılmış aktif ilanlara galeri markasını işle.
    await syncListingGalleryFields(ctx, player._id);
    // Galeri kurma başarımı anında açılsın (bir sonraki oturumu beklemeden).
    await checkAchievements(ctx, player._id);
    return null;
  },
});

// Galeri keşfi yalnızca galerisi olan oyuncuları indeks üzerinden sayfalar.
// Böylece normal oyuncular galeri sonuçlarını geciktirmez.
export const galleriesPaged = query({
  args: { paginationOpts: paginationOptsValidator, city: v.optional(v.string()), search: v.optional(v.string()) },
  returns: paginationResultValidator(v.object({
    ownerId: v.id('players'), name: v.string(), slug: v.string(), description: v.string(), theme: v.string(),
    floorCount: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))), garageOwned: v.optional(v.boolean()), ownedCustomizationIds: v.optional(v.array(v.string())),
    equippedCustomizationIds: v.optional(v.array(v.string())), ownerName: v.string(), username: v.string(), city: v.string(), level: v.number(), rating: v.number(),
    followerCount: v.number(), showcaseCount: v.number(), tier: v.number(), logoText: v.string(), trustScore: v.number(), verified: v.boolean(),
  })),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    const city = args.city === undefined ? undefined : canonicalCity(args.city);
    if (args.city !== undefined && (!city || city.length > 80)) throw new Error('Geçerli bir şehir seçiniz.');
    const search = args.search ? normalizeSearchText(args.search).slice(0, 80) : '';
    // Yeni indeks mevcut galeriler için doldurulana kadar canlı aramayı eski
    // indeksten sürdür; yarım kalmış bir backfill galerileri gizlememeli.
    const gallerySearchReady = search
      ? Boolean((await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique())?.gallerySearchReadyAt)
      : false;
    const source = search
      ? gallerySearchReady
        ? ctx.db.query('players').withSearchIndex('search_galleries', (q) => q.search('gallerySearchText', search))
        : ctx.db.query('players').withSearchIndex('search_directory', (q) => q.search('directorySearchText', search))
      : city
        ? ctx.db.query('players').withIndex('by_city_and_gallery_id', (q) => q.eq('city', city).gt('gallery.id', '')).order('asc')
        : ctx.db.query('players').withIndex('by_gallery_id', (q) => q.gt('gallery.id', '')).order('asc');
    const result = await source.paginate(args.paginationOpts);
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id, result.page.map((player) => player._id)) : new Set<string>();
    const players = result.page.filter((player) => player.gallery && (!city || player.city === city) && !blockedIds.has(player._id) && isDirectoryEligiblePlayer(player));
    const ranked = await Promise.all(players.map(async (player) => {
      const standing = await galleryStandingForPlayer(ctx, player);
      const showcase = await Promise.all(clampShowcaseVehicleIds(player.showcaseVehicleIds).map(id => ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', id)).unique()));
      const showcaseCount = showcase.filter(v => v && v.ownerType === 'player' && v.ownerId === player._id && !v.deletionArchiveState).length;
      return { player, trustScore: standing.trustScore, showcaseCount };
    }));
    // City's spatial order follows its index cursor; trust changes must not
    // move buildings between already loaded streets. Legacy discovery keeps its ranking.
    const ordered = city ? ranked : ranked.sort((a, b) => b.trustScore - a.trustScore || b.player.followerCount - a.player.followerCount);
    const page = ordered.map(({ player: p, trustScore, showcaseCount }) => ({
        ownerId: p._id,
        name: p.gallery!.name,
        slug: p.gallery!.slug,
        description: p.gallery!.description,
        theme: p.gallery!.theme,
        equippedCustomizationIds: galleryRenderCustomizations(p.gallery!),
        floorCount: p.gallery!.floorCount ?? 1,
        garageOwned: p.gallery!.garageOwned ?? false,
        ownedCustomizationIds: p.gallery!.ownedCustomizationIds ?? [],
        ownerName: p.displayName,
        username: p.username,
        city: p.city,
        level: p.level,
        rating: p.reputationRating,
        followerCount: p.followerCount,
        showcaseCount,
        tier: galleryTier(p),
        logoText: p.gallery!.logoText ?? 'SA',
        trustScore,
        verified: trustScore >= 80 && p.successfulSaleCount >= 5,
      }));
    return { ...result, page };
  },
});

export const updateGallery = mutation({
  args: { name: v.string(), description: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const name = args.name.trim();
    if (name.length < 3 || name.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
    await ctx.db.patch(player._id, {
      gallery: { ...player.gallery, name, slug: slugify(name), description: args.description.trim().slice(0, 120), theme: args.theme, plateText: args.plateText?.trim() || player.gallery.plateText, logoText: args.logoText?.trim().slice(0, 2).toLocaleUpperCase('tr-TR') || player.gallery.logoText || 'SA' },
      directorySearchText: directorySearchText({ ...player, gallery: { ...player.gallery, name } }),
      gallerySearchText: gallerySearchText({ ...player, gallery: { ...player.gallery, name } }),
    });
    // Ad/plaka ilanlara denormalize edildiği için aktif ilanlar tazelenir.
    await syncListingGalleryFields(ctx, player._id);
    return null;
  },
});

// Eski galerilerde modelin parçası olarak görünen çift flamayı bir defaya mahsus
// gerçek envanter kaydına dönüştürür. Yeni galeriler flamayı mağazadan satın alır.
export const migrateLegacyGalleryFlag = mutation({
  args: {},
  returns: v.boolean(),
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
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'purchaseCustomization', 20, 60_000);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const item = galleryCustomizationById(args.customizationId);
    if (!item) throw new Error('Galeri eşyası bulunamadı.');
    if (galleryTier(player) < item.minimumTier) throw new Error(`Bu eşya Tier ${item.minimumTier} galeri gerektirir.`);
    const owned = player.gallery.ownedCustomizationIds ?? [];
    if (owned.includes(item.id)) return false;
    if (availableBalance(player) < item.price) throw new Error('Kullanılabilir bakiye yetersiz.');
    await patchPlayerWithMetrics(ctx, player, {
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
  returns: v.boolean(),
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

async function directoryRows(ctx: QueryCtx, page: Doc<'players'>[], me: Awaited<ReturnType<typeof currentPlayer>>, ranked: boolean) {
    const blockedIds = me ? await blockedPlayerIds(ctx, me._id, page.map((player) => player._id)) : new Set<string>();
    const visible = page
      .filter((p) => (!me || p._id !== me._id) && !blockedIds.has(p._id) && isDirectoryEligiblePlayer(p))
    if (ranked) visible.sort((a, b) => b.level - a.level || b.followerCount - a.followerCount);
    return Promise.all(visible.map(async (p) => {
      const relation = me
        ? await ctx.db.query('playerFollows').withIndex('by_pair', (q) => q.eq('followerId', me._id).eq('followedId', p._id)).unique()
        : null;
      return {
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
        showcaseVehicleIds: clampShowcaseVehicleIds(p.showcaseVehicleIds),
        gallery: p.gallery ? { name: p.gallery.name, slug: p.gallery.slug, logoText: p.gallery.logoText } : undefined,
        isFollowing: Boolean(relation) || Boolean(me?.followingPlayerIds.includes(p._id)),
      };
    }));
}

// Oyuncu rehberinin mobil liste için sayfalı sürümü. Her sayfa kendi içinde
// seviye/takipçi önceliğine göre sıralanır; istemci yeni sayfaları sona ekler.
export const directoryPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(directoryPlayerValidator),
  handler: async (ctx, args) => {
    const me = await requirePlayer(ctx);
    // 1.0.8 clients call this query for every player. Keep the endpoint
    // compatible without exposing the full directory to non-admin accounts.
    if (!isAdminRole(me.role)) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('players')
      .withIndex('by_role', (q) => q.eq('role', 'player'))
      .paginate(args.paginationOpts);
    return { ...result, page: await directoryRows(ctx, result.page, me, true) };
  },
});

export const directorySearchPaged = query({
  args: { text: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(directoryPlayerValidator),
  handler: async (ctx, args) => {
    const me = await requirePlayer(ctx);
    const text = normalizeSearchText(args.text).slice(0, 80);
    if (text.length < 2) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db.query('players')
      .withSearchIndex('search_directory', (q) => q.search('directorySearchText', text))
      .paginate(args.paginationOpts);
    return { ...result, page: await directoryRows(ctx, result.page, me, false) };
  },
});

// Bir profilin takipçi ve takip listesini profil kartlarıyla birlikte döndürür.
// İki yöndeki engeller bu listelerde de gizlenir.
export const connections = query({
  args: { playerId: v.id('players') },
  returns: v.union(v.null(), v.object({
    playerId: v.id('players'), displayName: v.string(), followerCount: v.number(), followingCount: v.number(),
  })),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    // Gizlilik: takipçi/takip listesi yalnızca kişinin KENDİ profilinde görünür.
    // Başkasının bağlantı listesine (doğrudan link ile bile) erişilemez.
    if (!me || me._id !== args.playerId) return null;
    const target = await ctx.db.get(args.playerId);
    if (!target) return null;
    return {
      playerId: target._id,
      displayName: target.displayName,
      followerCount: target.followerCount,
      followingCount: target.followingPlayerIds.length,
    };
  },
});

export const connectionsPaged = query({
  args: {
    playerId: v.id('players'),
    direction: v.union(v.literal('followers'), v.literal('following')),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(connectionPlayerValidator),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me || me._id !== args.playerId) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const target = await ctx.db.get(args.playerId);
    if (!target) return { page: [], isDone: true, continueCursor: '' };
    const result = args.direction === 'followers'
      ? await ctx.db.query('playerFollows').withIndex('by_followed', (q) => q.eq('followedId', target._id)).paginate(args.paginationOpts)
      : await ctx.db.query('playerFollows').withIndex('by_follower', (q) => q.eq('followerId', target._id)).paginate(args.paginationOpts);
    const people = await Promise.all(result.page.map((follow) => ctx.db.get(
      args.direction === 'followers' ? follow.followerId : follow.followedId,
    )));
    const blockedIds = await blockedPlayerIds(ctx, me._id, people.filter((player): player is NonNullable<typeof player> => Boolean(player)).map((player) => player._id));
    const page = people
      .filter((player): player is NonNullable<typeof player> => Boolean(player) && !blockedIds.has(player!._id) && !isAdminRole(player!.role) && !isSystemUsername(player!.username))
      .map((player) => ({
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
        galleryLogoText: player.gallery?.logoText,
      }));
    return { ...result, page };
  },
});

// Girişli oyuncunun engellediği oyuncular (kaldırma ekranı için).
export const myBlockedPlayersPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(connectionPlayerValidator.omit('followerCount').extend({ blockedAt: v.number() })),
  handler: async (ctx, args) => {
    const me = await currentPlayer(ctx);
    if (!me) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('playerBlocks')
      .withIndex('by_blocker_createdAt', (q) => q.eq('blockerId', me._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const rows = await Promise.all(
      result.page.map(async (block) => {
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
          galleryLogoText: p.gallery?.logoText,
          blockedAt: block.createdAt,
        };
      }),
    );
    return { ...result, page: rows.filter((row): row is NonNullable<typeof row> => row !== null) };
  },
});

// Herkese açık profil kartı.
export const publicProfile = query({
  args: { playerId: v.id('players') },
  returns: v.union(v.null(), v.object({
    id: v.id('players'), role: roleValidator, displayName: v.string(), username: v.string(), avatarInitials: v.string(),
    avatarStyle: v.string(), city: v.string(), level: v.number(), levelTitle: v.string(), rating: v.number(), reviewCount: v.number(),
    saleCount: v.number(), successfulSaleCount: v.number(), followerCount: v.number(), followingCount: v.number(), memberSince: v.number(),
    profileFrame: v.string(), equippedBadgeId: v.optional(v.string()), showcaseVehicleIds: v.array(v.string()),
    gallery: v.optional(v.object({
      name: v.string(), slug: v.string(), description: v.string(), theme: v.string(), plateText: v.optional(v.string()), logoText: v.string(),
      announcement: v.optional(v.string()), ownedCustomizationIds: v.array(v.string()), equippedCustomizationIds: v.array(v.string()),
      floorCount: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))), garageOwned: v.optional(v.boolean()), garageVehicleId: v.optional(v.string()),
      trustScore: v.optional(v.number()), verified: v.optional(v.boolean()), benefits: galleryBenefitsValidator,
    })),
    isFollowing: v.boolean(), isBlocked: v.boolean(), blockedByProfile: v.boolean(), isSelf: v.boolean(),
  })),
  handler: async (ctx, args) => {
    const player = await ctx.db.get(args.playerId);
    if (!player) return null;
    if (player.accountStatus === 'deleted' || player.accountStatus === 'deletion_pending' || player.deletionRequestedAt !== undefined) return null;
    // Sistem görünümlü hesaplar profil olarak açılamaz (gezilemez/gizli).
    if (isSystemUsername(player.username)) return null;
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
      galleryStanding = await galleryStandingForPlayer(ctx, player);
    }
    return {
      id: player._id,
      role: player.role,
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
      memberSince: new Date(player.createdAt).getFullYear(),
      profileFrame: player.profileFrame,
      equippedBadgeId: contentHidden ? undefined : player.equippedBadgeId,
      showcaseVehicleIds: contentHidden ? [] : player.showcaseVehicleIds,
      gallery: !contentHidden && player.gallery ? {
        name: player.gallery.name,
        slug: player.gallery.slug,
        description: player.gallery.description,
        theme: player.gallery.theme,
        plateText: player.gallery.plateText,
        logoText: player.gallery.logoText ?? 'SA',
        announcement: player.gallery.announcement,
        floorCount: player.gallery.floorCount, garageOwned: player.gallery.garageOwned, garageVehicleId: player.gallery.garageVehicleId,
          ownedCustomizationIds: player.gallery.ownedCustomizationIds ?? [],
        equippedCustomizationIds: galleryRenderCustomizations(player.gallery),
        ...galleryStanding,
        benefits: {
          tier: galleryTier(player),
          inventorySlots: galleryCapacities(player).inventory,
          consignmentSlots: galleryCapacities(player).consignment,
          showcaseSlots: showcaseSlots(player.level),
          maxCommissionRate: maxCommissionRate(player),
          progression: galleryProgression(player),
        },
      } : undefined,
      isFollowing: contentHidden ? false : me ? me.followingPlayerIds.includes(player._id) : false,
      isBlocked: Boolean(block),
      blockedByProfile: Boolean(blockedByProfile),
      isSelf: me ? me._id === player._id : false,
    };
  },
});

// Oyuncunun cihaz push token'ını kaydeder (yinelenenleri birleştirir, son 5 cihaz).
export const registerPushToken = mutation({
  args: { token: v.string(), previousToken: v.optional(v.string()) },
  returns: v.object({ registered: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'registerPushToken', 10, 60_000);
    const token = args.token.trim();
    if (token.length > 200 || !/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,180}\]$/.test(token)) {
      throw new Error('Geçersiz push token.');
    }
    const now = Date.now();
    const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', token)).unique();
    if (registration?.playerId !== player._id) {
      if (registration) {
        const previousOwner = await ctx.db.get(registration.playerId);
        if (previousOwner) await ctx.db.patch(previousOwner._id, { pushTokens: (previousOwner.pushTokens ?? []).filter((value) => value !== token) });
        await ctx.db.patch(registration._id, { playerId: player._id, updatedAt: now });
      } else {
        await ctx.db.insert('pushTokenRegistrations', { token, playerId: player._id, createdAt: now, updatedAt: now });
      }
    } else {
      await ctx.db.patch(registration._id, { updatedAt: now });
    }
    const previousToken = args.previousToken;
    if (previousToken && previousToken !== token) {
      const previous = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', previousToken)).unique();
      if (previous?.playerId === player._id) await ctx.db.delete(previous._id);
    }
    const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', player._id)).order('desc').take(6);
    for (const stale of registrations.slice(5)) await ctx.db.delete(stale._id);
    const next = registrations.slice(0, 5).map((item) => item.token);
    await ctx.db.patch(player._id, { pushTokens: next });
    return { registered: true };
  },
});

export const unregisterPushToken = mutation({
  args: { token: v.string() },
  returns: v.object({ removed: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'unregisterPushToken', 10, 60_000);
    const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', args.token)).unique();
    const removed = registration?.playerId === player._id;
    if (removed) await ctx.db.delete(registration._id);
    const current = player.pushTokens ?? [];
    const next = current.filter((token) => token !== args.token);
    if (next.length !== current.length) await ctx.db.patch(player._id, { pushTokens: next });
    return { removed };
  },
});

// Legacy installs did not persist their device token locally. If permission is
// revoked before an upgraded client can register, only the authenticated
// account can clear its old registrations without knowing that token.
export const clearMyPushTokens = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'clearMyPushTokens', 10, 60_000);
    const registrations = await ctx.db.query('pushTokenRegistrations')
      .withIndex('by_player', (q) => q.eq('playerId', player._id)).take(50);
    if (registrations.length === 50) throw new Error('Bildirim kayıt sınırı aşıldı; destek ile iletişime geç.');
    for (const registration of registrations) await ctx.db.delete(registration._id);
    if (player.pushTokens?.length) await ctx.db.patch(player._id, { pushTokens: [] });
    return null;
  },
});

// Haftalık galeri işletme gideri (ekonomi sink'i). Cron ile çalışır. Gideri yalnızca
// kullanılabilir bakiyeden keser ve bakiyeyi asla eksiye düşürmez.
export const chargeGalleryUpkeep = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), charged: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const page = await ctx.db.query('players').paginate({
      cursor: args.cursor ?? null,
      numItems: 100,
    });
    const owners = page.page.filter((p) => p.gallery);
    let charged = 0;
    for (const owner of owners) {
      const fee = Math.min(galleryWeeklyUpkeep(owner), Math.max(0, availableBalance(owner)));
      if (fee <= 0) continue;
      await patchPlayerWithMetrics(ctx, owner, { balance: owner.balance - fee });
      await insertNotification(ctx, {
        playerId: owner._id,
        type: 'gallery_upkeep',
        title: 'Galeri işletme gideri',
        message: `${new Intl.NumberFormat('tr-TR').format(fee)} ₺ haftalık galeri işletme gideri hesabından düşüldü.`,
        read: false,
        createdAt: now,
      });
      charged += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.players.chargeGalleryUpkeep, {
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, charged, isDone: page.isDone };
  },
});
