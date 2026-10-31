import { internalMutation, mutation } from './functions';
import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { internal } from './_generated/api';
import { adjustGalleryInspectionSharedStats } from './lib/metrics';
import { currentPlayer, requirePlayer } from './lib/players';
import { xpRewards, levelUpBonus } from './lib/leveling';
import { notifyLevelUp } from './lib/trade';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { ensureVehicleCondition, conditionFingerprint, inspectionIsCurrent } from './lib/inspection';
import { blockedPlayerIds, assertPlayersCanInteract } from './lib/blocks';
import { Doc, Id } from './_generated/dataModel';
import { notify } from './lib/notify';
import { systemMarketAdmin } from './lib/systemAccounts';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { applyXpAndPatch } from './lib/playerXp';
import { permanentVehicleHistory } from './lib/brokerageValidators';
import { recordBrokerageInspection } from './lib/brokerageCosts';
import {
  INSPECTION_DURATION_MS,
  INSPECTION_REPORT_VALIDITY_MS,
  INSPECTION_REQUEST_TTL_MS,
} from '../shared/inspection';

const iso = (ms: number) => new Date(ms).toISOString();

export const permissionForListing = query({
  args: { listingGameId: v.string(), buyerId: v.optional(v.id('players')) },
  returns: v.union(v.literal('not_required'), v.literal('not_requested'), v.literal('pending'), v.literal('approved'), v.literal('denied')),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return 'not_requested';
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', args.listingGameId)).unique();
    if (!listing || listing.category === 'scrap' || listing.sellerId === 'system-scrap') return 'not_required';
    const expectedSellerId = listing.sellerType === 'system' ? (await systemMarketAdmin(ctx))?._id : listing.sellerId;
    if (!expectedSellerId) return 'not_requested';
    const isSeller = expectedSellerId === player._id;
    if (isSeller && !args.buyerId) return 'not_required';
    if (!isSeller && args.buyerId && args.buyerId !== player._id) return 'not_requested';
    const buyerId = isSeller ? args.buyerId! : player._id;
    const permission = await ctx.db.query('inspectionPermissions')
      .withIndex('by_listing_buyer', q => q.eq('listingGameId', args.listingGameId).eq('buyerId', buyerId)).unique();
    return permission?.sellerId === expectedSellerId ? permission.status : 'not_requested';
  },
});

export const pendingForConversation = query({
  args: { buyerId: v.id('players') },
  returns: v.array(v.object({ listingGameId: v.string(), title: v.string() })),
  handler: async (ctx, { buyerId }) => {
    const seller = await currentPlayer(ctx);
    if (!seller || seller._id === buyerId) return [];
    const requests = await ctx.db.query('inspectionPermissions')
      .withIndex('by_seller_buyer_status_updatedAt', q => q
        .eq('sellerId', seller._id).eq('buyerId', buyerId).eq('status', 'pending'))
      .order('desc').take(20);
    const listings = await Promise.all(requests.map(request => ctx.db.query('listings')
      .withIndex('by_gameId', q => q.eq('gameId', request.listingGameId)).unique()));
    return requests.flatMap((request, index) => {
      const listing = listings[index];
      if (!listing || listing.status !== 'active' || listing.sellerType !== 'player' || listing.sellerId !== seller._id) return [];
      return [{ listingGameId: request.listingGameId,
        title: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}` }];
    });
  },
});

function cancelInspection(message: string): never {
  throw new ConvexError({ code: 'INSPECTION_CANCELLED', message });
}
const conditionValidator = v.object({
  damageRecordKnown: v.optional(v.boolean()),
  permanentHistory: v.optional(permanentVehicleHistory),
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
  args: { listingGameId: v.string(), now: v.optional(v.number()) },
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
    const sellerId = ctx.db.normalizeId('players', listing.sellerId);
    if (!sellerId || listing.status !== 'active') return null;
    const report = await ctx.db.query('inspections').withIndex('by_listing_requester', q =>
      q.eq('listingGameId', listing.gameId).eq('requestedBy', sellerId)).order('desc').first();
    // Legacy reports without the scheduled expiry flag must not remain shared forever.
    if (!report || report.fee <= 0 || report.expired !== false || args.now === undefined
      || report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS <= args.now
      || !(await inspectionIsCurrent(ctx, report))) return null;
    const condition = report.condition;
    return {
      shared: true,
      galleryName: listing.sellerName,
      condition: {
        damageRecordKnown: condition.damageRecordKnown,
        permanentHistory: condition.permanentHistory,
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
        scrapNote: condition.scrapNote,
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
        expiresAt: await inspectionIsCurrent(ctx, report) ? report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS : 0,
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
      expiresAt: await inspectionIsCurrent(ctx, report) ? report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS : 0,
      condition: report.condition,
    };
  },
});

// İstemci kapatılsa bile başlayan ekspertiz sunucuda görünür kalır.
export const myPendingForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), v.object({
    requestId: v.id('inspectionRequests'),
    startedAt: v.number(),
    readyAt: v.number(),
    expiresAt: v.number(),
  })),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const request = await ctx.db.query('inspectionRequests')
      .withIndex('by_listingGameId_and_requestedBy', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc').first();
    return request ? { requestId: request._id, startedAt: request.createdAt, readyAt: request.readyAt, expiresAt: request.expiresAt } : null;
  },
});

// Ekspertiz sürecini sunucuda yetkilendirir. Burada para düşülmez; kayıt,
// tamamlanma mutation'ının başlangıcı doğrulamasını sağlar; ilan kapanırsa ücret alınmaz.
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
    if (previousReport && previousReport.inspectedAt + INSPECTION_REPORT_VALIDITY_MS > now && await inspectionIsCurrent(ctx, previousReport)) {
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
    if (listing.sellerType === 'player') await assertPlayersCanInteract(ctx, player._id, listing.sellerId as Id<'players'>);

    if (listing.sellerType === 'system' || listing.sellerId !== player._id) {
      const expectedSellerId = listing.sellerType === 'system' ? (await systemMarketAdmin(ctx))?._id : listing.sellerId;
      const permission = await ctx.db.query('inspectionPermissions')
        .withIndex('by_listing_buyer', q => q.eq('listingGameId', listing.gameId).eq('buyerId', player._id)).unique();
      if (permission?.sellerId !== expectedSellerId || permission?.status !== 'approved') {
        throw new Error(permission?.status === 'denied'
          ? 'Satıcı bu araç için ekspertize izin vermedi.'
          : 'Ekspertiz için önce satıcının onayını almalısınız.');
      }
    }

    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    const fee = inspectionFee(listing.price);
    if (availableBalance(player) < fee) throw new Error('Ekspertiz için kullanılabilir bakiyeniz yetersiz.');

    const existingRequest = await ctx.db
      .query('inspectionRequests')
      .withIndex('by_listingGameId_and_requestedBy', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
      .order('desc')
      .first();
    if (existingRequest && existingRequest.expiresAt > now) {
      // Önceki uygulama sürümünün başlattığı, henüz zamanlanmamış istekleri de
      // uygulama yeniden açılınca sunucu tarafında tamamla.
      await ctx.scheduler.runAt(Math.max(now, existingRequest.readyAt), internal.inspections.completeScheduled, { requestId: existingRequest._id });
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
    await ctx.scheduler.runAt(readyAt, internal.inspections.completeScheduled, { requestId });
    return { requestId, startedAt: now, readyAt };
  },
});

// Bir ilan için ekspertiz satın alır (ücret bakiyeden düşer, gerçek durum açığa çıkar).
// Public eski istemciler de aynı sonlandırma yolunu kullanır. Sunucu zamanlayıcısı
// birinci tamamlayan olsa bile rapor ve ücret tekilleştirilir.
export const runInspection = mutation({
  args: {
    listingGameId: v.string(),
    requestId: v.optional(v.id('inspectionRequests')),
  },
  returns: v.id('inspections'),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'runInspection', 20, 60_000);
    return completeInspectionRequest(ctx, player, args, Date.now());
  },
});

async function completeInspectionRequest(
  ctx: MutationCtx,
  player: Doc<'players'>,
  args: { listingGameId: string; requestId?: Id<'inspectionRequests'> },
  now: number,
): Promise<Id<'inspections'>> {
  const previous = await ctx.db
    .query('inspections')
    .withIndex('by_listing_requester', (q) => q.eq('listingGameId', args.listingGameId).eq('requestedBy', player._id))
    .order('desc').first();
  if (previous) {
    if (previous.inspectedAt + INSPECTION_REPORT_VALIDITY_MS > now && await inspectionIsCurrent(ctx, previous)) {
      return previous._id;
    }
    // Süresi dolmuşsa devam et (tekrar satın alacak).
  }

  const request = args.requestId ? await ctx.db.get(args.requestId) : null;
  if (!request) cancelInspection('Ekspertiz isteği bulunamadı; önce ekspertizi başlatın. Ücret alınmadı.');
  if (request) {
    if (request.requestedBy !== player._id || request.listingGameId !== args.listingGameId) {
      cancelInspection('Ekspertiz isteği bu hesaba veya ilana ait değil. Ücret alınmadı.');
    }
    if (request.expiresAt <= now) cancelInspection('Ekspertiz isteğinin süresi doldu. Ücret alınmadı.');
    if (request.readyAt > now) throw new Error('Ekspertiz henüz tamamlanmadı.');
  }

  const listing = await ctx.db
    .query('listings')
    .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
    .unique();
  if (!listing || listing.status !== 'active') cancelInspection('İlan artık aktif değil. Ekspertiz ücreti alınmadı.');
  if (listing?.status === 'active') {
    if (listing.category === 'scrap' || listing.sellerId === 'system-scrap') {
      cancelInspection('Hurdalık ilanlarında ekspertiz gerekmez. Ücret alınmadı.');
    }
    if (listing.sellerType === 'player') {
      try {
        await assertPlayersCanInteract(ctx, player._id, listing.sellerId as Id<'players'>);
      } catch {
        cancelInspection('Bu ilanın sahibiyle etkileşim artık mümkün değil. Ücret alınmadı.');
      }
      if (listing.sellerId !== player._id) {
        const permission = await ctx.db.query('inspectionPermissions')
          .withIndex('by_listing_buyer', q => q.eq('listingGameId', listing.gameId).eq('buyerId', player._id)).unique();
        if (permission?.sellerId !== listing.sellerId || permission?.status !== 'approved') {
          cancelInspection('Satıcı ekspertiz izni vermedi veya izni artık geçerli değil. Ücret alınmadı.');
        }
      }
    }
    if (listing.sellerType === 'system') {
      const expectedSellerId = (await systemMarketAdmin(ctx))?._id;
      const permission = await ctx.db.query('inspectionPermissions').withIndex('by_listing_buyer', q =>
        q.eq('listingGameId', listing.gameId).eq('buyerId', player._id)).unique();
      if (!expectedSellerId || permission?.sellerId !== expectedSellerId || permission.status !== 'approved')
        cancelInspection('Sistem Pazarı ekspertiz izni artık geçerli değil. Ücret alınmadı.');
    }
  }
  const vehicleGameId = request?.vehicleGameId ?? listing?.vehicleGameId;
  if (!vehicleGameId) cancelInspection('Araç kaydı bulunamadı. Ücret alınmadı.');
  const vehicle = await ctx.db
    .query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId))
    .unique();
  if (!vehicle) cancelInspection('Araç kaydı bulunamadı. Ücret alınmadı.');
  if (listing.vehicleGameId !== request.vehicleGameId || vehicle.ownerId !== (listing.consignedById ?? listing.sellerId)) {
    cancelInspection('Araç sahibi değişti. Ekspertiz ücreti alınmadı.');
  }
  const fee = inspectionFee(request?.listingPrice ?? listing?.price ?? 0);
  if (availableBalance(player) < fee) cancelInspection('Ekspertiz için kullanılabilir bakiyeniz yetersiz. Ücret alınmadı.');
  const condition = await ensureVehicleCondition(ctx, vehicle);

  const xp = await applyXpAndPatch(
    ctx,
    player,
    [{ reason: 'inspection', label: 'Ekspertiz kullanımı', amount: xpRewards.inspection }],
    (res) => ({ balance: player.balance - fee + levelUpBonus(player.level, res.level) }),
  );
  const bonus = levelUpBonus(player.level, xp.level);
  await recordBrokerageInspection(ctx, vehicle.gameId, player._id, fee);
  await recordWeeklyActivity(ctx, player, { xp: xp.xp - player.xp }, now);
  await notifyLevelUp(ctx, player._id, xp.level, bonus);

  const wasScrapped = vehicle.availability?.hasScrapHistory || vehicle.ownerId === 'system-scrap' || vehicle.ownerId === 'system-scrap-parts'
    || vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap' || record.ownerId === 'system-scrap-parts');
  const scrapNote = wasScrapped ? "DİKKAT: Bu araç hurdalık geçmişine sahiptir. Geçmişte ağır hasarlı olarak sisteme kaydedilmiş veya hurdalıktan çıkarılmıştır." : undefined;

  const conditionData = {
    ...(condition.damageRecordKnown !== undefined ? { damageRecordKnown: condition.damageRecordKnown } : {}),
    ...(condition.permanentHistory ? { permanentHistory: condition.permanentHistory } : {}),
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
      conditionFingerprint: conditionFingerprint(condition),
      expired: false,
    });
    await ctx.scheduler.runAfter(INSPECTION_REPORT_VALIDITY_MS, internal.inspections.expireReport, { reportId: previous._id, inspectedAt: now });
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
    conditionFingerprint: conditionFingerprint(condition),
    expired: false,
  });
  await ctx.scheduler.runAfter(INSPECTION_REPORT_VALIDITY_MS, internal.inspections.expireReport, { reportId, inspectedAt: now });
  if (request) await ctx.db.delete(request._id);
  return reportId;
}

// İstemci arka planda, kapalı veya ağsız olsa da bitiş sunucu tarafından yapılır.
export const completeScheduled = internalMutation({
  args: { requestId: v.id('inspectionRequests') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request) return null;
    const now = Date.now();
    if (request.readyAt > now) return null;
    const player = await ctx.db.get(request.requestedBy);
    if (!player || player.deletionRequestedAt || player.accountStatus === 'deleted'
      || player.banPermanent || (player.bannedUntil ?? 0) > now) {
      await ctx.db.delete(request._id);
      return null;
    }
    try {
      await completeInspectionRequest(ctx, player, { listingGameId: request.listingGameId, requestId: request._id }, now);
    } catch (error) {
      const data = error instanceof ConvexError ? error.data : null;
      if (!data || typeof data !== 'object' || Array.isArray(data) || data.code !== 'INSPECTION_CANCELLED') throw error;
      // İş kuralları değiştiyse ücret almadan isteği kaldırıp sebebi bildirir.
      await ctx.db.delete(request._id);
      await notify(ctx, { playerId: player._id, type: 'inspection_cancelled',
        title: 'Ekspertiz iptal edildi', message: String(data.message), push: false, now });
      return null;
    }
    await notify(ctx, { playerId: player._id, listingGameId: request.listingGameId, vehicleGameId: request.vehicleGameId,
      type: 'inspection_ready', title: 'Ekspertiz raporun hazır',
      message: 'Araç ekspertiz raporunu şimdi inceleyebilirsin.',
      data: { url: `/inspection/${request.listingGameId}` }, now });
    return null;
  },
});

// Materialized expiry makes shared reports disappear reactively, including on old clients.
export const expireReport = internalMutation({
  args: { reportId: v.id('inspections'), inspectedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const report = await ctx.db.get(args.reportId);
    if (report && report.inspectedAt === args.inspectedAt && report.inspectedAt + INSPECTION_REPORT_VALIDITY_MS <= Date.now()) {
      await ctx.db.patch(report._id, { expired: true });
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', report.listingGameId)).unique();
      if (listing?.inspectionShared && listing.sellerId === report.requestedBy) {
        await adjustGalleryInspectionSharedStats(ctx, listing, false);
        await ctx.db.patch(listing._id, { inspectionShared: false });
      }
    }
    return null;
  },
});
