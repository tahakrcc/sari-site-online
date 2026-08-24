import { v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { vehicleMatchesRequest } from './buyRequests';
import { triggerPriceAlerts } from './watchlist';
import { checkRateLimit } from './lib/rateLimit';
import { currentPlayer, requirePlayer } from './lib/players';
import {
  activeConsignmentLimit,
  galleryTier,
  galleryTrustScore,
  inventorySlots,
  maxCommissionRate,
  showcaseSlots,
} from './lib/gallery';
import { notifyGalleryFollowers } from './lib/galleryFollowers';

const DAY = 24 * 60 * 60 * 1000;
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);
const DASHBOARD_LIMITS = {
  activeListings: 120,
  ownedVehicles: 200,
  deals: 250,
  requests: 100,
  offers: 250,
  transactions: 200,
  saleDetails: 40,
  favoritesPerListing: 500,
  marketVehicles: 250,
} as const;

export const overview = query({
  args: {},
  handler: async (ctx) => {
    const gallery = await currentPlayer(ctx);
    if (!gallery?.gallery) return null;
    const now = Date.now();
    const [activeListings, ownedVehicles, deals, requests, offers, sellerTransactions, consignmentTransactions] = await Promise.all([
      ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', gallery._id).eq('status', 'active')).take(DASHBOARD_LIMITS.activeListings),
      ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', gallery._id)).take(DASHBOARD_LIMITS.ownedVehicles),
      ctx.db.query('galleryDeals').withIndex('by_gallery_updatedAt', (q) => q.eq('galleryOwnerId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.deals),
      ctx.db.query('buyRequests').withIndex('by_gallery_createdAt', (q) => q.eq('galleryOwnerId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.requests),
      ctx.db.query('offers').withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.offers),
      ctx.db.query('transactions').withIndex('by_seller_completedAt', (q) => q.eq('sellerId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.transactions),
      ctx.db.query('transactions').withIndex('by_gallery_completedAt', (q) => q.eq('galleryId', gallery._id)).order('desc').take(DASHBOARD_LIMITS.transactions),
    ]);
    const transactions = [...new Map(
      [...sellerTransactions, ...consignmentTransactions].map((transaction) => [transaction._id, transaction]),
    ).values()].sort((a, b) => b.completedAt - a.completedAt);
    const activeConsignments = activeListings.filter((listing) => listing.consignedById);
    const acceptedDeals = deals.filter((deal) => deal.status === 'accepted').length;
    const cancelledDeals = deals.filter((deal) => deal.status === 'rejected' || deal.status === 'cancelled').length;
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

    const saleDetails = await Promise.all(transactions.slice(0, DASHBOARD_LIMITS.saleDetails).map(async (transaction) => {
      const [vehicle, listing] = await Promise.all([
        ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', transaction.vehicleGameId)).unique(),
        ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', transaction.listingGameId)).unique(),
      ]);
      return { transaction, vehicle, listing };
    }));
    const saleDurations = saleDetails
      .filter((item) => item.listing)
      .map((item) => Math.max(0, item.transaction.completedAt - item.listing!.publishedAt));
    const averageSaleDays = saleDurations.length
      ? saleDurations.reduce((sum, duration) => sum + duration, 0) / saleDurations.length / DAY
      : 0;
    const brandCounts = new Map<string, number>();
    for (const item of saleDetails) {
      if (item.vehicle) brandCounts.set(item.vehicle.brand, (brandCounts.get(item.vehicle.brand) ?? 0) + 1);
    }
    const specialties = [...brandCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([brand, sales]) => ({ brand, sales, unlocked: sales >= 3 }));
    const responseDurations = deals.flatMap((deal) => {
      const response = deal.events.find((event) => event.type !== 'offer');
      return response ? [Math.max(0, response.createdAt - deal.createdAt)] : [];
    });
    const averageResponseHours = responseDurations.length
      ? responseDurations.reduce((sum, duration) => sum + duration, 0) / responseDurations.length / (60 * 60 * 1000)
      : 0;
    const sevenDays = transactions.filter((transaction) => transaction.completedAt >= now - 7 * DAY);
    const thirtyDays = transactions.filter((transaction) => transaction.completedAt >= now - 30 * DAY);
    const revenue = (items: typeof transactions) => items.reduce((sum, transaction) =>
      sum + (transaction.galleryId === gallery._id ? transaction.commission ?? 0 : transaction.price), 0);
    const decidedOffers = offers.filter((offer) => offer.status === 'accepted' || offer.status === 'rejected');
    const conversionRate = decidedOffers.length
      ? offers.filter((offer) => offer.status === 'accepted').length / decidedOffers.length
      : 0;
    const engagement = await Promise.all(activeListings.map(async (listing) => {
      const [stats, favorites] = await Promise.all([
        ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId)).unique(),
        ctx.db.query('favorites').withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId)).take(DASHBOARD_LIMITS.favoritesPerListing),
      ]);
      return [listing.gameId, { views: stats?.viewCount ?? 0, favorites: favorites.length }] as const;
    }));
    const engagementByListing = new Map(engagement);

    const activeRequests = requests.filter((request) => request.status === 'active' && request.expiresAt > now);
    const marketVehicles = await ctx.db.query('vehicles').take(DASHBOARD_LIMITS.marketVehicles);
    const matches = activeRequests.map((request) => {
      const candidates = marketVehicles
        .filter((vehicle) => vehicle.ownerId !== gallery._id && vehicleMatchesRequest(vehicle, request))
        .sort((a, b) => Math.abs(a.marketValue - request.maxPrice) - Math.abs(b.marketValue - request.maxPrice))
        .slice(0, 3);
      return {
        requestId: request._id,
        label: [request.brand, request.model].filter(Boolean).join(' ') || 'Tüm araçlar',
        maxPrice: request.maxPrice,
        candidateCount: marketVehicles.filter((vehicle) => vehicle.ownerId !== gallery._id && vehicleMatchesRequest(vehicle, request)).length,
        candidates: candidates.map((vehicle) => ({
          vehicleGameId: vehicle.gameId,
          title: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
          marketValue: vehicle.marketValue,
          ownerName: vehicle.ownerName,
        })),
      };
    });

    return {
      gallery: {
        name: gallery.gallery.name,
        announcement: gallery.gallery.announcement,
        tier: galleryTier(gallery.level),
        verified: trustScore >= 80 && gallery.successfulSaleCount >= 5,
        trustScore,
        specialties,
        milestones: [10, 50, 100].map((target) => ({ target, unlocked: gallery.successfulSaleCount >= target })),
      },
      capacity: {
        // Kapasite yalnızca seviye/tier ile artar; parayla slot satın alma kaldırıldı.
        // Mevcut (eskiden satın alınmış) ek slotlar korunur.
        inventory: {
          used: ownedVehicles.length,
          limit: inventorySlots(gallery.level) + (gallery.gallery.extraInventorySlots ?? 0),
        },
        consignment: {
          used: activeConsignments.length,
          limit: activeConsignmentLimit(gallery.level) + (gallery.gallery.extraConsignmentSlots ?? 0),
        },
        showcase: {
          used: Math.min(gallery.showcaseVehicleIds.length, showcaseSlots(gallery.level)),
          limit: showcaseSlots(gallery.level),
        },
        maxCommissionRate: maxCommissionRate(gallery.level),
      },
      metrics: {
        activeListings: activeListings.length,
        pendingDeals: deals.filter((deal) => deal.status === 'pending' || deal.status === 'countered').length,
        activeBuyRequests: activeRequests.length,
        followerCount: gallery.followerCount,
        averageSaleDays,
        averageResponseHours,
        conversionRate,
        inspectionShareRate,
        sevenDayRevenue: revenue(sevenDays),
        thirtyDayRevenue: revenue(thirtyDays),
        recentCommission: consignmentTransactions.reduce((sum, transaction) => sum + (transaction.commission ?? 0), 0),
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
      recentSales: saleDetails.slice(0, 5).map(({ transaction, vehicle }) => ({
        id: transaction._id,
        title: vehicle ? `${vehicle.brand} ${vehicle.model}` : transaction.vehicleGameId,
        price: transaction.price,
        commission: transaction.commission ?? 0,
        completedAt: transaction.completedAt,
      })),
    };
  },
});

export const recordListingView = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const viewer = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerId === viewer._id) return;
    const now = Date.now();
    const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId)).unique();
    if (stats?.recentViewerIds?.includes(viewer._id)) return;
    if (stats) await ctx.db.patch(stats._id, { viewCount: stats.viewCount + 1, recentViewerIds: [...(stats.recentViewerIds ?? []), viewer._id].slice(-500), lastViewedAt: now });
    else await ctx.db.insert('listingStats', { listingGameId: listing.gameId, viewCount: 1, recentViewerIds: [viewer._id], lastViewedAt: now });
  },
});

export const bulkManageListings = mutation({
  args: {
    listingGameIds: v.array(v.string()),
    priceChangePercent: v.optional(v.number()),
    inspectionShared: v.optional(v.boolean()),
  },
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
    const now = Date.now();
    let updated = 0;
    for (const gameId of ids) {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique();
      if (!listing || listing.status !== 'active' || listing.sellerId !== gallery._id) continue;
      const nextPrice = percent === undefined ? listing.price : Math.max(1, Math.round(listing.price * (1 + percent / 100)));
      await ctx.db.patch(listing._id, {
        price: nextPrice,
        inspectionShared: args.inspectionShared ?? listing.inspectionShared,
      });
      if (nextPrice < listing.price) await triggerPriceAlerts(ctx, listing.gameId, listing.vehicleGameId, `${listing.brand} ${listing.model}`, nextPrice);
      if (listing.consignedById && nextPrice !== listing.price) {
        await ctx.db.insert('notifications', {
          playerId: listing.consignedById,
          listingGameId: listing.gameId,
          vehicleGameId: listing.vehicleGameId,
          type: 'gallery_update',
          title: 'Konsinye ilan fiyatı güncellendi',
          message: `${listing.brand} ${listing.model} ilanı ${fmt(nextPrice)} ₺ olarak güncellendi.`,
          read: false,
          createdAt: now,
        });
      }
      updated += 1;
    }
    if (updated > 0 && percent !== undefined && percent < 0) {
      await notifyGalleryFollowers(ctx, gallery._id, {
        title: `${gallery.gallery.name} fiyatlarını güncelledi`,
        message: `${updated} galeri ilanında %${Math.abs(percent)} fiyat indirimi yapıldı.`,
      });
    }
    return { updated };
  },
});

export const publishAnnouncement = mutation({
  args: { message: v.string() },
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
