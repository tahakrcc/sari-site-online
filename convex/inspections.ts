import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { applyXp } from './lib/xp';
import { xpRewards } from './lib/leveling';
import { availableBalance } from './lib/balance';
import { ensureVehicleCondition } from './lib/inspection';

const iso = (ms: number) => new Date(ms).toISOString();

function inspectionFee(listingPrice: number) {
  return Math.max(7_500, Math.round((listingPrice * 0.004) / 500) * 500);
}

// Galeri, ilanın ekspertiz raporunu ücretsiz paylaştıysa gizli durumu döndürür (yoksa null).
// Böylece alıcı galeri aracını ekspertiz ödemeden görebilir (Faz 1 / C).
export const sharedForListing = query({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || !listing.inspectionShared) return null;
    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', listing.vehicleGameId))
      .unique();
    if (!condition) return null;
    return {
      shared: true,
      galleryName: listing.sellerName,
      condition: {
        enginePercent: condition.enginePercent,
        transmissionPercent: condition.transmissionPercent,
        bodyPercent: condition.bodyPercent,
        paintedParts: condition.paintedParts,
        replacedParts: condition.replacedParts,
        damageRecord: condition.damageRecord,
        airbagStatus: condition.airbagStatus,
        mileageVerified: condition.mileageVerified,
        overallPercent: condition.overallPercent,
      },
    };
  },
});

export const myReports = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const reports = await ctx.db
      .query('inspections')
      .withIndex('by_requester', (q) => q.eq('requestedBy', player._id))
      .collect();
    return reports.map((r) => ({
      id: r._id,
      listingId: r.listingGameId,
      vehicleId: r.vehicleGameId,
      requestedBy: r.requestedBy,
      fee: r.fee,
      inspectedAt: iso(r.inspectedAt),
      condition: r.condition,
    }));
  },
});

// Bir ilan için ekspertiz satın alır (ücret bakiyeden düşer, gerçek durum açığa çıkar).
export const runInspection = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const previous = (
      await ctx.db
        .query('inspections')
        .withIndex('by_listing_requester', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
        .collect()
    )[0];
    if (previous) return previous._id;

    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan artık aktif değil.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId === player._id) throw new Error('Kendi aracınız için ekspertiz satın alamazsınız.');

    const condition = await ensureVehicleCondition(ctx, vehicle);

    const fee = inspectionFee(listing.price);
    if (availableBalance(player) < fee) throw new Error('Ekspertiz için kullanılabilir bakiyeniz yetersiz.');

    const xp = applyXp(player, [{ reason: 'inspection', label: 'Ekspertiz kullanımı', amount: xpRewards.inspection }]);
    await ctx.db.patch(player._id, { balance: player.balance - fee, ...xp });

    const now = Date.now();
    return ctx.db.insert('inspections', {
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      requestedBy: player._id,
      fee,
      inspectedAt: now,
      condition: {
        enginePercent: condition.enginePercent,
        transmissionPercent: condition.transmissionPercent,
        bodyPercent: condition.bodyPercent,
        paintedParts: condition.paintedParts,
        replacedParts: condition.replacedParts,
        damageRecord: condition.damageRecord,
        airbagStatus: condition.airbagStatus,
        mileageVerified: condition.mileageVerified,
        overallPercent: condition.overallPercent,
      },
    });
  },
});
