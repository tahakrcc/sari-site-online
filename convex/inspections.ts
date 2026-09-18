import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { mutation, query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { xpRewards, levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { ensureVehicleCondition } from './lib/inspection';
import { blockedPlayerIds, assertPlayersCanInteract } from './lib/blocks';
import { Id } from './_generated/dataModel';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';
import {
  INSPECTION_DURATION_MS,
  INSPECTION_REPORT_VALIDITY_MS,
  INSPECTION_REQUEST_TTL_MS,
} from '../shared/inspection';

const iso = (ms: number) => new Date(ms).toISOString();
const conditionValidator = v.object({
  enginePercent: v.number(),
  transmissionPercent: v.number(),
  bodyPercent: v.number(),
  localPaintedParts: v.optional(v.array(v.string())),
  paintedParts: v.array(v.string()),
  replacedParts: v.array(v.string()),
  damageRecord: v.number(),
  airbagStatus: v.string(),
  mileageVerified: v.boolean(),
  overallPercent: v.number(),
  scrapNote: v.optional(v.string()),
});
const reportClientValidator = v.object({
  id: v.id('inspections'),
  listingId: v.string(),
  vehicleId: v.string(),
  requestedBy: v.id('players'),
  fee: v.number(),
  inspectedAt: v.string(),
  expiresAt: v.number(),
  condition: conditionValidator,
});

function inspectionFee(listingPrice: number) {
  return Math.max(7_500, Math.round((listingPrice * 0.004) / 500) * 500);
}

// Galeri, ilanın ekspertiz raporunu ücretsiz paylaştıysa gizli durumu döndürür (yoksa null).
// Böylece alıcı galeri aracını ekspertiz ödemeden görebilir (Faz 1 / C).
export const sharedForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), v.object({
    shared: v.boolean(),
    galleryName: v.string(),
    condition: conditionValidator,
  })),
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || listing.kind === 'emergency' || !listing.inspectionShared) return null;
    const viewer = await currentPlayer(ctx);
    if (viewer && listing.sellerType === 'player' && (await blockedPlayerIds(ctx, viewer._id, [listing.sellerId])).has(listing.sellerId)) return null;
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
        localPaintedParts: condition.localPaintedParts ?? [],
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

export const myReportsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(reportClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('inspections')
      .withIndex('by_requester_inspectedAt', (q) => q.eq('requestedBy', player._id))
      .order('desc')
      .paginate(args.paginationOpts);

    const page = await Promise.all(result.page.map(async (report) => {
      return {
        id: report._id,
        listingId: report.listingGameId,
        vehicleId: report.vehicleGameId,
        requestedBy: report.requestedBy,
        fee: report.fee,
        inspectedAt: iso(report.inspectedAt),
        expiresAt: report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS,
        condition: report.condition,
      };
    }));
    return { ...result, page };
  },
});

// Tek ilana ait ekspertiz raporu: ilan detayında tüm rapor listesini indirip
// istemcide aramak yerine hedefli indeks okumasıyla döner (null = rapor yok).
export const myInspectionForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), reportClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const report = await ctx.db
      .query('inspections')
      .withIndex('by_listing_requester', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc')
      .first();
    if (!report) return null;
    return {
      id: report._id,
      listingId: report.listingGameId,
      vehicleId: report.vehicleGameId,
      requestedBy: report.requestedBy,
      fee: report.fee,
      inspectedAt: iso(report.inspectedAt),
      expiresAt: report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS,
      condition: report.condition,
    };
  },
});

// Ekspertiz sürecini sunucuda yetkilendirir. Burada para düşülmez; kayıt,
// tamamlanma mutation'ının ilan sonradan kapansa bile başlangıcı doğrulamasını sağlar.
export const beginInspection = mutation({
  args: { listingGameId: v.string() },
  returns: v.object({
    requestId: v.union(v.id('inspectionRequests'), v.null()),
    startedAt: v.number(),
    readyAt: v.number(),
  }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'beginInspection', 10, 60_000);
    const now = Date.now();
    const previousReport = await ctx.db
      .query('inspections')
      .withIndex('by_listing_requester', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc')
      .first();
    if (previousReport && previousReport.inspectedAt + INSPECTION_REPORT_VALIDITY_MS > now) {
      return { requestId: null, startedAt: now, readyAt: now };
    }

    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan artık aktif değil.');
    if (listing.category === 'scrap' || listing.sellerId === 'system-scrap') {
      throw new Error('Hurdalık ilanlarının kondisyonu sistem tarafından doğrulanır; ekspertiz gerekmez.');
    }
    if (listing.kind === 'emergency') throw new Error('Acil Satılık ilanlarında ekspertiz yapılamaz.');
    if (listing.sellerType === 'player') await assertPlayersCanInteract(ctx, player._id, listing.sellerId as Id<'players'>);

    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId === player._id) throw new Error('Kendi aracınız için ekspertiz satın alamazsınız.');
    const fee = inspectionFee(listing.price);
    if (availableBalance(player) < fee) throw new Error('Ekspertiz için kullanılabilir bakiyeniz yetersiz.');

    const existingRequest = await ctx.db
      .query('inspectionRequests')
      .withIndex('by_listingGameId_and_requestedBy', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc')
      .first();
    if (existingRequest && existingRequest.expiresAt > now) {
      return {
        requestId: existingRequest._id,
        startedAt: existingRequest.createdAt,
        readyAt: existingRequest.readyAt,
      };
    }
    if (existingRequest) await ctx.db.delete(existingRequest._id);

    const readyAt = now + INSPECTION_DURATION_MS;
    const requestId = await ctx.db.insert('inspectionRequests', {
      listingGameId: listing.gameId,
      vehicleGameId: listing.vehicleGameId,
      requestedBy: player._id,
      listingPrice: listing.price,
      readyAt,
      expiresAt: now + INSPECTION_REQUEST_TTL_MS,
      createdAt: now,
    });
    return { requestId, startedAt: now, readyAt };
  },
});

// Bir ilan için ekspertiz satın alır (ücret bakiyeden düşer, gerçek durum açığa çıkar).
export const runInspection = mutation({
  args: {
    listingGameId: v.string(),
    requestId: v.optional(v.id('inspectionRequests')),
  },
  returns: v.id('inspections'),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'runInspection', 20, 60_000);
    const previous = await ctx.db
      .query('inspections')
      .withIndex('by_listing_requester', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc').first();
    const now = Date.now();
    if (previous) {
      if (previous.inspectedAt + INSPECTION_REPORT_VALIDITY_MS > now) {
        return previous._id;
      }
      // Süresi dolmuşsa devam et (tekrar satın alacak).
    }

    const request = args.requestId ? await ctx.db.get(args.requestId) : null;
    if (args.requestId && !request) throw new Error('Ekspertiz isteği bulunamadı veya daha önce tamamlandı.');
    if (request) {
      if (request.requestedBy !== player._id || request.listingGameId !== args.listingGameId) {
        throw new Error('Ekspertiz isteği bu hesaba veya ilana ait değil.');
      }
      if (request.expiresAt <= now) throw new Error('Ekspertiz isteğinin süresi doldu.');
      if (request.readyAt > now) throw new Error('Ekspertiz henüz tamamlanmadı.');
    }

    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if ((!listing || listing.status !== 'active') && !request) throw new Error('İlan artık aktif değil.');
    if (listing?.status === 'active') {
      if (listing.category === 'scrap' || listing.sellerId === 'system-scrap') {
        throw new Error('Hurdalık ilanlarının kondisyonu sistem tarafından doğrulanır; ekspertiz gerekmez.');
      }
      if (listing.kind === 'emergency') throw new Error('Acil Satılık ilanlarında ekspertiz yapılamaz.');
      if (listing.sellerType === 'player') await assertPlayersCanInteract(ctx, player._id, listing.sellerId as Id<'players'>);
    }
    const vehicleGameId = request?.vehicleGameId ?? listing?.vehicleGameId;
    if (!vehicleGameId) throw new Error('Araç kaydı bulunamadı.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (listing?.status === 'active' && vehicle.ownerId === player._id) throw new Error('Kendi aracınız için ekspertiz satın alamazsınız.');
    const condition = await ensureVehicleCondition(ctx, vehicle);

    const fee = inspectionFee(request?.listingPrice ?? listing?.price ?? 0);
    if (availableBalance(player) < fee) throw new Error('Ekspertiz için kullanılabilir bakiyeniz yetersiz.');

    const xp = await applyXpAndPatch(
      ctx,
      player,
      [{ reason: 'inspection', label: 'Ekspertiz kullanımı', amount: xpRewards.inspection }],
      (res) => ({ balance: player.balance - fee + levelUpBonus(player.level, res.level) }),
    );
    const bonus = levelUpBonus(player.level, xp.level);
    await recordWeeklyActivity(ctx, player, { xp: xp.xp - player.xp }, now);
    await notifyLevelUp(ctx, player._id, xp.level, bonus);

    const wasScrapped = vehicle.ownerId === 'system-scrap' || vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap');
    const scrapNote = wasScrapped ? "DİKKAT: Bu araç hurdalık geçmişine sahiptir. Geçmişte ağır hasarlı olarak sisteme kaydedilmiş veya hurdalıktan çıkarılmıştır." : undefined;

    const conditionData = {
      enginePercent: condition.enginePercent,
      transmissionPercent: condition.transmissionPercent,
      bodyPercent: condition.bodyPercent,
      localPaintedParts: condition.localPaintedParts ?? [],
      paintedParts: condition.paintedParts,
      replacedParts: condition.replacedParts,
      damageRecord: condition.damageRecord,
      airbagStatus: condition.airbagStatus,
      mileageVerified: condition.mileageVerified,
      overallPercent: condition.overallPercent,
      scrapNote,
    };

    if (previous) {
      await ctx.db.patch(previous._id, {
        fee,
        inspectedAt: now,
        condition: conditionData,
      });
      if (request) await ctx.db.delete(request._id);
      return previous._id;
    }

    const reportId = await ctx.db.insert('inspections', {
      listingGameId: args.listingGameId,
      vehicleGameId: vehicle.gameId,
      requestedBy: player._id,
      fee,
      inspectedAt: now,
      condition: conditionData,
    });
    if (request) await ctx.db.delete(request._id);
    return reportId;
  },
});
