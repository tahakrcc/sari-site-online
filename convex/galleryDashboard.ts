import { readGalleryHistory } from './lib/galleryHistory';
import { mutation } from './functions';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { normalizeSearchText } from '../shared/search';
import { availabilityEligibility } from './lib/vehicleAvailability';
import { blockedPlayerIds } from './lib/blocks';
import { boundedMarketPagination } from './lib/marketPagination';
import { activeListingCountsFor } from './listings';
import { galleryCapacities } from '../shared/galleryUpgrades';
import { galleryProgression } from '../shared/galleryProgression';
import { v } from 'convex/values';

import { query } from './_generated/server';
import { buyRequestExpiry, vehicleMatchesRequest } from './buyRequests';
import { checkRateLimit } from './lib/rateLimit';
import { currentPlayer, requirePlayer } from './lib/players';
import {
  galleryTier,
  galleryProgressionValidator,
  galleryTrustScore,
  maxCommissionRate,
  showcaseSlots,
} from './lib/gallery';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { enqueuePriceDropFanout } from './lib/notificationFanout';
import { adjustGalleryInspectionSharedStats } from './lib/metrics';
import { insertNotification } from './lib/commonCounters';
import { galleryInventoryCapacity } from './lib/trade';
import { requireShareableInspection } from './lib/inspection';

const DAY = 24 * 60 * 60 * 1000;
const DASHBOARD_LIMITS = {
  activeListings: 120,
  requests: 100,
  transactions: 5,
  saleDetails: 5,
  favoritesPerListing: 500,
  marketVehicles: 250,
} as const;

const galleryOverviewValidator = v.union(v.null(), v.object({
  historyMetricsReady: v.boolean(),
  gallery: v.object({
    name: v.string(), announcement: v.optional(v.string()), tier: v.number(), verified: v.boolean(), trustScore: v.number(),
    progression: v.optional(galleryProgressionValidator),
    specialties: v.array(v.object({ brand: v.string(), sales: v.number(), unlocked: v.boolean() })),
    milestones: v.array(v.object({ target: v.number(), unlocked: v.boolean() })),
  }),
  capacity: v.object({
    inventory: v.object({ used: v.number(), limit: v.number() }),
    listings: v.object({ used: v.number(), limit: v.number() }),
    consignment: v.object({ used: v.number(), limit: v.number() }),
    showcase: v.object({ used: v.number(), limit: v.number() }),
    maxCommissionRate: v.number(),
  }),
  metrics: v.object({
    activeListings: v.number(), pendingDeals: v.number(), activeBuyRequests: v.number(), followerCount: v.number(),
    averageSaleDays: v.number(), averageResponseHours: v.number(), conversionRate: v.number(), inspectionShareRate: v.number(),
    sevenDayRevenue: v.number(), thirtyDayRevenue: v.number(), recentCommission: v.number(), totalViews: v.number(), totalFavorites: v.number(),
  }),
  listings: v.array(v.object({
    id: v.string(), brand: v.string(), model: v.string(), title: v.string(), price: v.number(), consignment: v.boolean(),
    inspectionShared: v.boolean(), publishedAt: v.number(), views: v.number(), favorites: v.number(),
  })),
  matches: v.array(v.object({
    requestId: v.id('buyRequests'), label: v.string(), maxPrice: v.number(), candidateCount: v.number(),
    candidates: v.array(v.object({ vehicleGameId: v.string(), title: v.string(), marketValue: v.number(), ownerName: v.string() })),
  })),
  recentSales: v.array(v.object({ id: v.id('transactions'), title: v.string(), price: v.number(), commission: v.number(), completedAt: v.number() })),
}));

export const overview = query({
  // refreshKey: istemci UTC gün-tazeleme anahtarı (7/30 gün pencereleri gün sınırında
  // kayar; dakika-churn gereksiz). YYYY-MM-DD günü hesaplama sınırıdır.
  args: { refreshKey: v.optional(v.string()), includeCandidates: v.optional(v.boolean()) },
  returns: galleryOverviewValidator,
  handler: async (ctx, args) => {
    const gallery = await currentPlayer(ctx);
    if (!gallery?.gallery) return null;
    const now = Date.now();
    const [activeListings, inventory, requests, sellerTransactions, consignmentTransactions, historyState] = await Promise.all([
      ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', gallery._id).eq('status', 'active')).take(DASHBOARD_LIMITS.activeListings),
      galleryInventoryCapacity(ctx, gallery),
      ctx.db.query('buyRequests').withIndex('by_gallery_status_createdAt', (q) => q.eq('galleryOwnerId', gallery._id).eq('status', 'active')).order('desc').take(DASHBOARD_LIMITS.requests),
      ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.transactions),
      ctx.db.query('transactions').withIndex('by_gallery_completedAt', (q) => q.eq('galleryId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.transactions),
      ctx.db.query('galleryHistoryReady').withIndex('by_key', q => q.eq('key', 'v1')).unique(),
    ]);
    const transactions = [...new Map(
      [...sellerTransactions, ...consignmentTransactions].map((transaction) => [transaction._id, transaction]),
    ).values()].sort((a, b) => b.completedAt - a.completedAt);
    const activeConsignments = activeListings.filter((listing) => listing.consignedById);
    const historyMetricsReady = historyState !== null;
    // The client refreshes the UTC date once per day. Include today and the
    // preceding 6/29 calendar days; never label a truncated sample as a total.
    const parsedDay = args.refreshKey && /^\d{4}-\d{2}-\d{2}$/.test(args.refreshKey)
      ? Date.parse(`${args.refreshKey}T00:00:00Z`) : NaN;
    const dayStart = Number.isFinite(parsedDay) ? parsedDay : Math.floor(now / DAY) * DAY;
    const history = historyMetricsReady ? await readGalleryHistory(ctx, gallery._id, dayStart) : null;
    const acceptedDeals = history?.acceptedDeals ?? 0;
    const cancelledDeals = history?.cancelledDeals ?? 0;
    const inspectionShareRate = activeListings.length
      ? activeListings.filter((listing) => listing.inspectionShared).length / activeListings.length
      : 0;
    const trustScore = galleryTrustScore({
      rating: gallery.reputationRating,
      successfulSales: gallery.successfulSaleCount,
      totalSales: gallery.saleCount,
      inspectionShareRate,
      acceptedDeals,
      cancelledDeals,
    });

    // Satış başlığı/markası ve ilan yayın zamanı işlem belgesinde denormalize
    // tutulur; artık satış başına araç+ilan belgesi tekrar okunmaz.
    const saleDetails = transactions.slice(0, DASHBOARD_LIMITS.saleDetails);
    const specialties = history?.specialties ?? [];
    const averageSaleDays = history?.averageSaleDays ?? 0;
    const averageResponseHours = history?.averageResponseHours ?? 0;
    const conversionRate = history?.conversionRate ?? 0;
    // Favoriler artık listingStats.favoriteCount sayacından okunur; ilan başına
    // yüzlerce favori belgesi taranmaz.
    const engagement = await Promise.all(activeListings.map(async (listing) => {
      const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId)).unique();
      return [listing.gameId, { views: stats?.viewCount ?? 0, favorites: stats?.favoriteCount ?? 0 }] as const;
    }));
    const engagementByListing = new Map(engagement);

    const activeRequests = requests.filter((request) => request.status === 'active' && buyRequestExpiry(request) > now);
    // Legacy clients retain the old preview; new clients load a selected request
    // through candidatesPaged and never scan this shared pool.
    const marketVehicles = args.includeCandidates !== false && activeRequests.length
      ? await ctx.db.query('vehicles').take(DASHBOARD_LIMITS.marketVehicles)
      : [];
    const matches = activeRequests.map((request) => {
      const matchingVehicles = marketVehicles
        .filter((vehicle) => vehicle.ownerId !== gallery._id && vehicleMatchesRequest(vehicle, request));
      const candidates = matchingVehicles
        .sort((a, b) => Math.abs(a.marketValue - request.maxPrice) - Math.abs(b.marketValue - request.maxPrice))
        .slice(0, 3);
      return {
        requestId: request._id,
        label: [request.brand, request.model].filter(Boolean).join(' ') || 'Tüm araçlar',
        maxPrice: request.maxPrice,
        candidateCount: matchingVehicles.length,
        candidates: candidates.map((vehicle) => ({
          vehicleGameId: vehicle.gameId,
          title: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
          marketValue: vehicle.marketValue,
          ownerName: vehicle.ownerName,
        })),
      };
    });

    const listingCounts = await activeListingCountsFor(ctx, gallery);
    return {
      historyMetricsReady,
      gallery: {
        name: gallery.gallery.name,
        announcement: gallery.gallery.announcement,
        tier: galleryTier(gallery),
        progression: galleryProgression(gallery),
        verified: historyMetricsReady && trustScore >= 80 && gallery.successfulSaleCount >= 5,
        trustScore,
        specialties,
        milestones: [10, 50, 100].map((target) => ({ target, unlocked: gallery.successfulSaleCount >= target })),
      },
      capacity: {
        // Kapasite galeri ticari gelişimiyle artar; eski kazanılmış haklar korunur.
        // Mevcut (eskiden satın alınmış) ek slotlar korunur.
        inventory: {
          used: inventory?.used ?? 0,
          limit: inventory?.limit ?? galleryCapacities(gallery).inventory,
        },
        listings: { used: listingCounts.activeGalleryCount + listingCounts.activePersonalCount, limit: galleryCapacities(gallery).listings },
        consignment: {
          used: activeConsignments.length,
          limit: galleryCapacities(gallery).consignment,
        },
        showcase: {
          used: Math.min(gallery.showcaseVehicleIds.length, showcaseSlots(gallery.level)),
          limit: showcaseSlots(gallery.level),
        },
        maxCommissionRate: maxCommissionRate(gallery),
      },
      metrics: {
        activeListings: activeListings.length,
        pendingDeals: history?.pendingDeals ?? 0,
        activeBuyRequests: activeRequests.length,
        followerCount: gallery.followerCount,
        averageSaleDays,
        averageResponseHours,
        conversionRate,
        inspectionShareRate,
        sevenDayRevenue: history?.sevenDayRevenue ?? 0,
        thirtyDayRevenue: history?.thirtyDayRevenue ?? 0,
        recentCommission: history?.recentCommission ?? 0,
        totalViews: engagement.reduce((sum, [, value]) => sum + value.views, 0),
        totalFavorites: engagement.reduce((sum, [, value]) => sum + value.favorites, 0),
      },
      listings: activeListings.map((listing) => ({
        id: listing.gameId,
        brand: listing.brand,
        model: listing.model,
        title: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`,
        price: listing.price,
        consignment: Boolean(listing.consignedById),
        inspectionShared: Boolean(listing.inspectionShared),
        publishedAt: listing.publishedAt,
        views: engagementByListing.get(listing.gameId)?.views ?? 0,
        favorites: engagementByListing.get(listing.gameId)?.favorites ?? 0,
      })),
      matches,
      recentSales: saleDetails.slice(0, 5).map((transaction) => ({
        id: transaction._id,
        title: transaction.vehicleTitle ?? transaction.vehicleGameId,
        price: transaction.price,
        commission: transaction.commission ?? 0,
        completedAt: transaction.completedAt,
      })),
    };
  },
});

const matchCandidateValidator = v.object({
  vehicleGameId: v.string(), title: v.string(), marketValue: v.number(), ownerName: v.string(),
});

export const candidatesPaged = query({
  args: { requestId: v.id('buyRequests'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(matchCandidateValidator),
  handler: async (ctx, args) => {
    const gallery = await currentPlayer(ctx);
    const empty = { page: [], isDone: true, continueCursor: '' };
    if (!gallery?.gallery) return empty;
    const request = await ctx.db.get(args.requestId);
    const now = Date.now();
    if (!request || request.galleryOwnerId !== gallery._id || request.status !== 'active' || buyRequestExpiry(request) <= now) return empty;
    const search = normalizeSearchText([request.brand, request.model].filter(Boolean).join(' '));
    const pagination = boundedMarketPagination(args.paginationOpts);
    const result = search
      ? await ctx.db.query('vehicles').withSearchIndex('search_market', q => q.search('searchText', search)
          .eq('ownerType', 'player').eq('deletionArchiveState', undefined)).paginate(pagination)
      : await ctx.db.query('vehicles').withIndex('by_ownerType_and_deletionArchiveState_and_marketValue', q => q
          .eq('ownerType', 'player').eq('deletionArchiveState', undefined).lte('marketValue', request.maxPrice))
          .order('desc').paginate(pagination);
    const eligible = result.page.filter(vehicle => vehicle.ownerId !== gallery._id
      && vehicle.marketValue <= request.maxPrice && vehicleMatchesRequest(vehicle, request)
      && availabilityEligibility(vehicle, now) === 'eligible' && !vehicle.availability?.partsOnly && !vehicle.availability?.hasUnrepairedDamage);
    const blocked = await blockedPlayerIds(ctx, gallery._id, eligible.map(v => v.ownerId));
    return { ...result, page: eligible.filter(vehicle => !blocked.has(vehicle.ownerId)).map(vehicle => ({
      vehicleGameId: vehicle.gameId, title: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      marketValue: vehicle.marketValue, ownerName: vehicle.ownerName,
    })) };
  },
});

export const recordListingView = mutation({
  args: { listingGameId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const viewer = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerId === viewer._id) return null;
    const now = Date.now();
    const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId)).unique();
    if (stats?.recentViewerIds?.includes(viewer._id)) return null;
    if (stats) await ctx.db.patch(stats._id, { viewCount: stats.viewCount + 1, recentViewerIds: [...(stats.recentViewerIds ?? []), viewer._id].slice(-500), lastViewedAt: now });
    else await ctx.db.insert('listingStats', { listingGameId: listing.gameId, viewCount: 1, recentViewerIds: [viewer._id], lastViewedAt: now });
    return null;
  },
});

// 1.0.2 galeri ekranının toplu işlem sözleşmesi. En fazla 20 ilan işler ve
// güncel sayaç/bildirim altyapısını kullanır.
export const bulkManageListings = mutation({
  args: {
    listingGameIds: v.array(v.string()),
    priceChangePercent: v.optional(v.number()),
    inspectionShared: v.optional(v.boolean()),
  },
  returns: v.object({ updated: v.number() }),
  handler: async (ctx, args) => {
    const gallery = await requirePlayer(ctx);
    if (!gallery.gallery) throw new Error('Bu işlem yalnızca galerilere açıktır.');
    const ids = [...new Set(args.listingGameIds)].slice(0, 20);
    if (!ids.length) throw new Error('En az bir ilan seçmelisiniz.');
    const percent = args.priceChangePercent;
    if (percent !== undefined && (!Number.isFinite(percent) || percent < -20 || percent > 20 || percent === 0)) {
      throw new Error('Toplu fiyat değişimi -%20 ile +%20 arasında olmalıdır.');
    }
    if (percent === undefined && args.inspectionShared === undefined) throw new Error('Uygulanacak bir değişiklik seçmelisiniz.');

    let updated = 0;
    for (const gameId of ids) {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique();
      if (!listing || listing.status !== 'active' || listing.sellerId !== gallery._id) continue;
      const nextPrice = percent === undefined ? listing.price : Math.max(1, Math.round(listing.price * (1 + percent / 100)));
      if (listing.consignedById && nextPrice !== listing.price) {
        throw new Error('Konsinye ilanların fiyatı toplu işlemle değiştirilemez; araç sahibinin açık onayı gerekir.');
      }
      const nextInspectionShared = args.inspectionShared ?? Boolean(listing.inspectionShared);
      if (args.inspectionShared === true) await requireShareableInspection(ctx, listing);
      if (nextInspectionShared !== Boolean(listing.inspectionShared)) {
        await adjustGalleryInspectionSharedStats(ctx, listing, nextInspectionShared);
      }
      await ctx.db.patch(listing._id, { price: nextPrice, inspectionShared: nextInspectionShared });
      if (nextPrice < listing.price) {
        await enqueuePriceDropFanout(ctx, {
          listingGameId: listing.gameId,
          vehicleGameId: listing.vehicleGameId,
          sellerId: gallery._id,
          listingTitle: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`,
          oldPrice: listing.price,
          newPrice: nextPrice,
          galleryOwnerId: gallery._id,
          galleryTitle: `${gallery.gallery.name} fiyat düşürdü`,
          galleryMessage: `${listing.brand} ${listing.model} artık ${new Intl.NumberFormat('tr-TR').format(nextPrice)} ₺.`,
        });
      }
      if (listing.consignedById && nextPrice !== listing.price) {
        await insertNotification(ctx, {
          playerId: listing.consignedById,
          listingGameId: listing.gameId,
          vehicleGameId: listing.vehicleGameId,
          type: 'gallery_update',
          title: 'Konsinye ilan fiyatı güncellendi',
          message: `${listing.brand} ${listing.model} ilanı ${new Intl.NumberFormat('tr-TR').format(nextPrice)} ₺ olarak güncellendi.`,
          read: false,
          createdAt: Date.now(),
        });
      }
      updated += 1;
    }
    return { updated };
  },
});

export const publishAnnouncement = mutation({
  args: { message: v.string() },
  returns: v.object({ notified: v.number() }),
  handler: async (ctx, args) => {
    const gallery = await requirePlayer(ctx);
    if (!gallery.gallery) throw new Error('Duyuru yalnızca galerilere açıktır.');
    await checkRateLimit(ctx, gallery._id, 'galleryAnnouncement', 2, 12 * 60 * 60 * 1000);
    const message = args.message.trim().slice(0, 160);
    if (message.length < 5) throw new Error('Duyuru en az 5 karakter olmalıdır.');
    const now = Date.now();
    await ctx.db.patch(gallery._id, {
      gallery: { ...gallery.gallery, announcement: message, announcementUpdatedAt: now },
    });
    const notified = await notifyGalleryFollowers(ctx, gallery._id, {
      title: `${gallery.gallery.name} duyurusu`,
      message,
    });
    return { notified };
  },
});
