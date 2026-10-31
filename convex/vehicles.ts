import { mutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, QueryCtx, MutationCtx } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { toClientVehicle, resolveVehiclePhotos } from './lib/mappers';
import { blockedPlayerIds } from './lib/blocks';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { synthesizeCondition } from './lib/inspection';
import { updateSystemStats } from './lib/systemStats';
import {
  inferLegacyPartDamage,
  inferDamageClass,
  damagedPartsForEvent,
  deterministicRepairRoll,
  repairOutcomeForSeverity,
  totalLossRepairChance,
} from './lib/vehicleDamage';
import { vehiclePartIds } from '../shared/vehicleParts';
import { checkAchievements } from './lib/achievements';
import { setGalleryPlacement } from './lib/galleryPlacement';
import { MAX_SHOWCASE_VEHICLES } from '../shared/showcase';
import { SCRAP_ECONOMY } from '../shared/economyConfig';
import { clientVehicleValidator } from './lib/clientValidators';
import { buildListingSearchTokens, normalizeSearchText } from '../shared/search';
import { wantedVehicleKey } from '../shared/wantedMatching';
import { buyRequestExpiry, vehicleMatchesRequest } from './buyRequests';
import { assertNoBrokerageSaleLock, availabilityEligibility, markVehicleScrapHistory, setVehicleConditionAvailability } from './lib/vehicleAvailability';
import { insertTransactionWithMetrics, patchPlayerWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './lib/metrics';
import { availableBalance } from './lib/balance';
import { recordBrokerageRepair } from './lib/brokerageCosts';
import { recordOwnershipTransition } from './lib/vehicleOwnershipEvents';

const damageClassValidator = v.union(
  v.literal('none'),
  v.literal('light'),
  v.literal('medium'),
  v.literal('heavy'),
  v.literal('total_loss'),
);
const vehicleEventValidator = v.object({
  _id: v.id('vehicleEvents'),
  _creationTime: v.number(),
  vehicleGameId: v.string(),
  playerId: v.optional(v.id('players')),
  type: v.union(v.literal('accident'), v.literal('maintenance'), v.literal('milestone'), v.literal('admin_added'), v.literal('admin_removed')),
  title: v.string(),
  description: v.string(),
  damagedParts: v.optional(v.array(v.string())),
  accidentSeverity: v.optional(v.union(v.literal('light'), v.literal('medium'), v.literal('heavy'), v.literal('total_loss'))),
  location: v.optional(v.string()),
  createdAt: v.number(),
});

async function currentDamageClass(
  ctx: QueryCtx | MutationCtx,
  vehicle: { gameId: string; marketValue: number },
  condition: {
    damageClass?: 'none' | 'light' | 'medium' | 'heavy' | 'total_loss';
    damagedParts?: string[];
    repairCost?: number;
  },
) {
  const latestAccident = await ctx.db
    .query('vehicleEvents')
    .withIndex('by_vehicle_type', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('type', 'accident'))
    .order('desc')
    .first();
  return inferDamageClass({
    storedClass: condition.damageClass,
    latestAccidentSeverity: latestAccident?.accidentSeverity,
    damagedPartCount: condition.damagedParts?.length ?? 0,
    repairCost: condition.repairCost ?? 0,
    marketValue: vehicle.marketValue,
  });
}

// Reaktif liste sorgularında istemciye gönderilen azami araç sayısı (bkz. listings.LIST_LIMIT).
const LIST_LIMIT = 250;

function isPartsOnlyDamage(condition: {
  drivability?: 'drivable' | 'requires_repair' | 'scrap';
  damageVersion?: number;
  repairAttemptVersion?: number;
  repairAttemptOutcome?: 'success' | 'failed';
}) {
  return condition.drivability === 'scrap' || (condition.repairAttemptOutcome === 'failed'
    && condition.repairAttemptVersion === (condition.damageVersion ?? 0));
}

export function effectiveRepairCost(
  vehicle: { ownershipHistory: Array<{ ownerId: string }>; availability?: { hasScrapHistory: boolean } },
  repairCost: number | undefined,
) {
  const baseCost = repairCost || 50_000;
  return (vehicle.availability?.hasScrapHistory
    ?? vehicle.ownershipHistory.some((entry) => entry.ownerId === 'system-scrap' || entry.ownerId === 'system-scrap-parts'))
    ? Math.floor(baseCost * 0.3)
    : baseCost;
}

export function partsOnlyScrapPrice(marketValue: number) {
  return Math.max(1, Math.floor(marketValue * SCRAP_ECONOMY.partsOnlyRate));
}

// Koleksiyon ekranı: yalnızca nadir/özel/tekil araçlar (by_rarity indeksiyle).
export const collectibles = query({
  args: {},
  returns: v.array(clientVehicleValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    const groups = await Promise.all(
      (['special', 'rare', 'unique'] as const).map((rarity) =>
        ctx.db.query('vehicles').withIndex('by_rarity_deletionArchiveState', (q) => q.eq('rarity', rarity).eq('deletionArchiveState', undefined)).take(LIST_LIMIT),
      ),
    );
    const candidates = groups.flat();
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id, candidates.filter((vehicle) => vehicle.ownerType === 'player').map((vehicle) => vehicle.ownerId)) : new Set<string>();
    const visible = candidates
      .filter((vehicle) => vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id));
  },
});

export const get = query({
  args: { gameId: v.string() },
  returns: v.union(v.null(), clientVehicleValidator),
  handler: async (ctx, args) => {
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .first();
    if (!vehicle || vehicle.deletionArchiveState) return null;
    const player = await currentPlayer(ctx);
    if (player && vehicle.ownerType === 'player' && (await blockedPlayerIds(ctx, player._id, [vehicle.ownerId])).has(vehicle.ownerId)) return null;
    const photos = await resolveVehiclePhotos(ctx, [vehicle]);
    return toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id);
  },
});

// Profil/galeri vitrini genel araç havuzuna bağlı değildir. En fazla üç kimliği
// doğrudan indeksle çözer ve istenen sırayı korur.
export const byGameIds = query({
  args: { gameIds: v.array(v.string()) },
  returns: v.array(clientVehicleValidator),
  handler: async (ctx, args) => {
    const gameIds = [...new Set(args.gameIds)].slice(0, MAX_SHOWCASE_VEHICLES);
    const player = await currentPlayer(ctx);
    const rows = await Promise.all(gameIds.map((gameId) => ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
      .unique()));
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id, rows.filter((vehicle) => vehicle?.ownerType === 'player').map((vehicle) => vehicle!.ownerId)) : new Set<string>();
    const visible = rows.filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(
      vehicle && !vehicle.deletionArchiveState && (vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId)),
    ));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id));
  },
});

export const byGameIdsBatch = query({
  args: { gameIds: v.array(v.string()) },
  returns: v.array(clientVehicleValidator),
  handler: async (ctx, args) => {
    const gameIds = [...new Set(args.gameIds)].slice(0, 100);
    const player = await currentPlayer(ctx);
    const rows = await Promise.all(gameIds.map((gameId) => ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
      .unique()));
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id, rows.filter((vehicle) => vehicle?.ownerType === 'player').map((vehicle) => vehicle!.ownerId)) : new Set<string>();
    const visible = rows.filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(
      vehicle && !vehicle.deletionArchiveState && (vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId)),
    ));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id));
  },
});

// Vitrine konulan aracın sahibine özel stüdyo pozunu kaydeder. Fotoğraf, ilan
// foto akışıyla aynı doğrulama boru hattından (listingMediaUploads) geçmiş olmalıdır.
export const setShowcasePhoto = mutation({
  args: { vehicleGameId: v.string(), storageId: v.id('_storage'), addToShowcase: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id || vehicle.deletionArchiveState) {
      throw new Error('Yalnızca sahip olduğunuz aracın vitrin fotoğrafını değiştirebilirsiniz.');
    }
    const selected = player.showcaseVehicleIds.includes(args.vehicleGameId);
    if (args.addToShowcase && !selected && player.showcaseVehicleIds.length >= MAX_SHOWCASE_VEHICLES) {
      throw new Error(`Vitrinde en fazla ${MAX_SHOWCASE_VEHICLES} araç olabilir.`);
    }
    const upload = await ctx.db
      .query('listingMediaUploads')
      .withIndex('by_storage', (q) => q.eq('storageId', args.storageId))
      .unique();
    if (!upload || upload.playerId !== player._id || (upload.claimedAt && vehicle.showcasePhotoStorageId !== args.storageId)) {
      throw new Error('Vitrin fotoğrafı doğrulanamadı veya daha önce kullanılmış.');
    }
    if (args.addToShowcase && !selected) {
      await setGalleryPlacement(ctx, player, vehicle, 'showcase');
      await checkAchievements(ctx, player._id);
    }
    await ctx.db.patch(upload._id, { claimedAt: upload.claimedAt ?? Date.now(), cleanupAt: undefined });
    // Önceki vitrin fotosunun depolama kaydını temizle (yalnızca bu araca aitse).
    const previous = vehicle.showcasePhotoStorageId;
    await ctx.db.patch(vehicle._id, { showcasePhotoStorageId: args.storageId });
    if (previous && previous !== args.storageId) {
      await ctx.storage.delete(previous).catch(() => undefined);
    }
    return null;
  },
});

export const hideVehicleEvent = mutation({
  args: { eventId: v.id('vehicleEvents') },
  returns: v.object({ hidden: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error('Olay kaydı bulunamadı.');
    if (event.playerId !== player._id) {
      throw new Error('Bu olayı kendi listenizden kaldıramazsınız.');
    }

    const existing = await ctx.db
      .query('hiddenVehicleEvents')
      .withIndex('by_player_and_event', (q) => q.eq('playerId', player._id).eq('eventId', args.eventId))
      .unique();
    if (!existing) {
      await ctx.db.insert('hiddenVehicleEvents', {
        playerId: player._id,
        eventId: args.eventId,
        hiddenAt: Date.now(),
      });
    }
    return { hidden: true };
  },
});

export const myVehicleIdsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.string()),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((vehicle) => vehicle.gameId) };
  },
});

// Mağazadaki 1.0.2 istemcisi uygulama açılışında bu eski sorguya abone oluyor.
// Endpoint kaldırılırsa Convex hatası React hata sınırını tetikleyip tüm ekranı
// kapatıyor. Yeni istemci yukarıdaki sayfalı sorguyu kullanır; bu uyumluluk
// sorgusu eski sürümün önceki davranışıyla aynı biçimde 1.000 kayıtta sınırlıdır.
export const myVehicleIds = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const vehicles = await ctx.db
      .query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
      .take(1_000);
    return vehicles.map((vehicle) => vehicle.gameId);
  },
});

// Tek bir araç için sabit maliyetli, kimliği sunucuda çözülen sahiplik kontrolü.
export const isOwnedByMe = query({
  args: { vehicleGameId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    return Boolean(
      vehicle
      && vehicle.ownerType === 'player'
      && vehicle.ownerId === player._id
      && vehicle.deletionArchiveState === undefined,
    );
  },
});

export const minePaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    query: v.optional(v.string()),
    wantedRequestId: v.optional(v.id('wantedRequests')),
  },
  returns: paginationResultValidator(clientVehicleValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };

    const wantedRequest = args.wantedRequestId ? await ctx.db.get(args.wantedRequestId) : null;
    if (args.wantedRequestId && (!wantedRequest || wantedRequest.status !== 'active' || wantedRequest.buyerId === player._id)) {
      return { page: [], isDone: true, continueCursor: '' };
    }

    // Arama sayfalamadan ÖNCE sunucuda uygulanır: 10.000 araçlı garajda bile
    // "boş ara sayfalar" oluşmaz, istemci tüm garajı taramak zorunda kalmaz.
    const search = args.query?.trim();
    const wantedMatchReady = wantedRequest
      ? (await ctx.db.query('systemMetrics').withIndex('by_key', q => q.eq('key', 'global')).unique())?.wantedMatchReadyAt !== undefined
      : false;
    const result = wantedRequest
      ? wantedMatchReady ? await ctx.db
          .query('vehicles')
          .withIndex('by_owner_wantedMatchKey', (q) => q.eq('ownerId', player._id)
            .eq('deletionArchiveState', undefined)
            .eq('wantedMatchKey', wantedVehicleKey(wantedRequest.brand, wantedRequest.model)))
          .order('desc')
          .paginate(args.paginationOpts)
        : await ctx.db
          .query('vehicles')
          .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id)
            .eq('deletionArchiveState', undefined))
          .order('desc')
          .paginate(args.paginationOpts)
      : search
      ? await ctx.db
          .query('vehicles')
          .withSearchIndex('search_owner', (q) =>
            q.search('searchText', normalizeSearchText(search)).eq('ownerId', player._id).eq('deletionArchiveState', undefined))
          .paginate(args.paginationOpts)
      : await ctx.db
          .query('vehicles')
          .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
          .order('desc')
          .paginate(args.paginationOpts);

    const matchingVehicles = wantedRequest && !wantedMatchReady
      ? result.page.filter((vehicle) => wantedVehicleKey(vehicle.brand, vehicle.model) === wantedVehicleKey(wantedRequest.brand, wantedRequest.model))
      : result.page;
    const photos = await resolveVehiclePhotos(ctx, matchingVehicles);

    const now = Date.now();
    const page = matchingVehicles.map((vehicle) => {
      const clientVehicle = toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id);
      const eligibility = availabilityEligibility(vehicle, now);
      const listingEligibility = eligibility;
      const availability = vehicle.availability;
      return {
        ...clientVehicle,
        isListed: listingEligibility === 'listed',
        listingEligibility,
        activeGalleryDeal: availability?.activeGalleryDealId && availability.activeGalleryName
          && availability.activeGalleryStatus && availability.activeGalleryMode
          && availability.activeGalleryPrice !== undefined ? {
            id: availability.activeGalleryDealId,
            galleryName: availability.activeGalleryName,
            status: availability.activeGalleryStatus,
            mode: availability.activeGalleryMode,
            price: availability.activeGalleryPrice,
            commissionRate: availability.activeGalleryCommissionRate,
            cancellationFee: availability.activeGalleryCancellationFee ?? 0,
          } : undefined,
      };
    });

    return { ...result, page };
  },
});

// Galeriye satış/konsinye seçim penceresi. Başka bir galeriye açık teklif
// gönderilmiş araçlar gizlenmez; istemci teklif durumunu gösterip geri çekebilir.
// İlan ve takas gibi gerçek engeller yine sunucuda filtrelenir.
export const mineGallerySaleCandidatesPaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    query: v.optional(v.string()),
    buyRequestId: v.optional(v.id('buyRequests')),
  },
  returns: paginationResultValidator(clientVehicleValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };

    const request = args.buyRequestId ? await ctx.db.get(args.buyRequestId) : null;
    const validRequest = request && request.status === 'active' && buyRequestExpiry(request) > Date.now() && request.galleryOwnerId !== player._id
      ? request
      : null;
    // Metin araması sayfalamadan önce arama indeksiyle uygulanır; alım-talebi
    // eşleşmesi ve uygunluk gibi metin dışı süzgeçler sayfa üstünde kalır.
    const search = args.query?.trim();
    const result = search
      ? await ctx.db
          .query('vehicles')
          .withSearchIndex('search_owner', (q) =>
            q.search('searchText', normalizeSearchText(search)).eq('ownerId', player._id).eq('deletionArchiveState', undefined))
          .paginate(args.paginationOpts)
      : await ctx.db
          .query('vehicles')
          .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
          .order('desc')
          .paginate(args.paginationOpts);

    if (args.buyRequestId && !validRequest) return { ...result, page: [] };

    const candidates = result.page.filter((vehicle) => {
      if (validRequest && !vehicleMatchesRequest(vehicle, validRequest)) return false;
      return true;
    });

    const now = Date.now();
    const visible = candidates.filter((vehicle) => {
      const eligibility = availabilityEligibility(vehicle, now);
      return eligibility === 'eligible' || eligibility === 'gallery_deal';
    });
    const photos = await resolveVehiclePhotos(ctx, visible);
    return {
      ...result,
      page: visible.map((vehicle) => {
        const state = vehicle.availability;
        const hasDeal = availabilityEligibility(vehicle, now) === 'gallery_deal';
        return {
          ...toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id),
          listingEligibility: hasDeal ? 'gallery_deal' as const : 'eligible' as const,
          activeGalleryDeal: hasDeal && state?.activeGalleryDealId && state.activeGalleryName
            && state.activeGalleryStatus && state.activeGalleryMode && state.activeGalleryPrice !== undefined ? {
            id: state.activeGalleryDealId,
            galleryName: state.activeGalleryName,
            status: state.activeGalleryStatus,
            mode: state.activeGalleryMode,
            price: state.activeGalleryPrice,
            commissionRate: state.activeGalleryCommissionRate,
            cancellationFee: state.activeGalleryCancellationFee ?? 0,
          } : undefined,
        };
      }),
    };
  },
});

export const mySpecialVehicles = query({
  args: {},
  returns: v.array(clientVehicleValidator),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const groups = await Promise.all((['special', 'rare', 'unique'] as const).map((rarity) =>
      ctx.db.query('vehicles').withIndex('by_owner_rarity', (q) => q.eq('ownerId', player._id).eq('rarity', rarity)).take(100)
    ));
    const vehicles = groups.flat().filter((vehicle) => !vehicle.deletionArchiveState);
    const photos = await resolveVehiclePhotos(ctx, vehicles);
    return vehicles.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id));
  },
});

// Aracın sahibine, ilan formunda kullanılabilecek başlangıç beyanını verir.
// Motor/şanzıman yüzdeleri gibi gizli ekspertiz ayrıntıları istemciye açılmaz.
export const myDeclarationDefaults = query({
  args: { gameId: v.string() },
  returns: v.object({
    vehicleGameId: v.string(),
    bodyParts: v.record(v.string(), v.string()),
    damageRecordClaim: v.number(),
    damageRecordKnown: v.optional(v.boolean()),
    repairCost: v.number(),
    damageClass: damageClassValidator,
    repairSuccessChance: v.number(),
    repairAttemptFailed: v.boolean(),
    airbagClaim: v.string(),
  }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .first();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Bu aracın kondisyon beyanına erişemezsiniz.');
    }

    const storedCondition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .first();
    const condition = storedCondition ?? synthesizeCondition(vehicle);
    const bodyParts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
    for (const part of condition.localPaintedParts ?? []) {
      if (part in bodyParts) bodyParts[part] = 'local_paint';
    }
    for (const part of condition.paintedParts) {
      if (part in bodyParts) bodyParts[part] = 'painted';
    }
    for (const part of condition.replacedParts) {
      if (part in bodyParts) bodyParts[part] = 'replaced';
    }

    for (const part of (condition.damagedParts || [])) {
      if (part in bodyParts) bodyParts[part] = 'damaged';
    }

    const airbagClaim = ['original', 'deployed', 'repaired'].includes(condition.airbagStatus)
      ? condition.airbagStatus
      : 'unknown';
    return {
      vehicleGameId: vehicle.gameId,
      bodyParts,
      damageRecordClaim: condition.damageRecord,
      damageRecordKnown: 'damageRecordKnown' in condition ? condition.damageRecordKnown : undefined,
      repairCost: condition.damagedParts?.length
        ? effectiveRepairCost(vehicle, condition.repairCost)
        : 0,
      damageClass: await currentDamageClass(ctx, vehicle, condition),
      repairSuccessChance: condition.damagedParts?.length
        ? totalLossRepairChance(condition.damagedParts.length)
        : 100,
      repairAttemptFailed:
        condition.repairAttemptVersion === (condition.damageVersion ?? 0) &&
        condition.repairAttemptOutcome === 'failed',
      airbagClaim,
    };
  },
});

export const repairVehicle = mutation({
  args: { vehicleGameId: v.string() },
  returns: v.union(
    v.object({ status: v.literal('failed'), cost: v.number(), successChance: v.number() }),
    v.object({
      status: v.literal('success'),
      cost: v.number(),
      outcomes: v.array(v.object({
        part: v.string(),
        status: v.union(v.literal('local_paint'), v.literal('painted'), v.literal('replaced')),
      })),
      totals: v.object({ localPainted: v.number(), painted: v.number(), replaced: v.number() }),
      successChance: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await assertNoBrokerageSaleLock(ctx, args.vehicleGameId);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }
    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Araçta tamir edilecek hasar yok.');
    }
    if (condition.drivability === 'scrap') throw new Error('Bu araç yalnızca parça olarak değerlendirilebilir.');

    const cost = effectiveRepairCost(vehicle, condition.repairCost);

    if (availableBalance(player) < cost) {
      throw new Error(`Tamir ücreti olan ${cost.toLocaleString('tr-TR')} TL için bakiyeniz yetersiz.`);
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const damageVersion = condition.damageVersion ?? 0;
    const successChance = damageClass === 'total_loss'
      ? totalLossRepairChance(condition.damagedParts.length)
      : 100;

    if (
      damageClass === 'total_loss' &&
      condition.repairAttemptVersion === damageVersion &&
      condition.repairAttemptOutcome === 'failed'
    ) {
      throw new Error('Bu pert araç için tamir denemesi daha önce başarısız oldu. Yeniden denenemez.');
    }

    if (damageClass === 'total_loss' && deterministicRepairRoll(vehicle.gameId, damageVersion) >= successChance) {
      const diagnosticFee = Math.max(1, Math.round(cost * 0.1));
      await recordBrokerageRepair(ctx, vehicle.gameId, player._id, diagnosticFee);
      await patchPlayerWithMetrics(ctx, player, { balance: player.balance - diagnosticFee });
      await ctx.db.patch(condition._id, {
        repairAttemptVersion: damageVersion,
        repairAttemptOutcome: 'failed',
        scrapOffer: undefined,
      });
      await setVehicleConditionAvailability(ctx, vehicle.gameId, {
        damagedParts: condition.damagedParts,
        damageVersion,
        repairAttemptVersion: damageVersion,
        repairAttemptOutcome: 'failed',
      });
      await ctx.db.insert('vehicleEvents', {
        vehicleGameId: vehicle.gameId,
        playerId: player._id,
        type: 'maintenance',
        title: 'Pert Araç Tamiri Başarısız',
        description: `Servis incelemesinde aracın güvenli şekilde onarılamayacağı belirlendi. ${diagnosticFee.toLocaleString('tr-TR')} TL teşhis ve işçilik bedeli tahsil edildi.`,
        location: player.city,
        createdAt: Date.now(),
      });
      return { status: 'failed' as const, cost: diagnosticFee, successChance };
    }

    // Bakiyeden düş
    await recordBrokerageRepair(ctx, vehicle.gameId, player._id, cost);
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance - cost });

    const localPainted = new Set(condition.localPaintedParts ?? []);
    const painted = new Set(condition.paintedParts);
    const replaced = new Set(condition.replacedParts);
    const resultCounts = { local_paint: 0, painted: 0, replaced: 0 };
    const outcomes: Array<{ part: string; status: 'local_paint' | 'painted' | 'replaced' }> = [];

    for (const part of condition.damagedParts) {
      const severity = condition.damageSeverityByPart?.[part] ?? inferLegacyPartDamage({
        vehicleGameId: vehicle.gameId,
        part,
        damagedPartCount: condition.damagedParts.length,
        repairCost: condition.repairCost ?? 0,
        marketValue: vehicle.marketValue,
      });
      const outcome = repairOutcomeForSeverity(severity);

      // Önceki onarım geçmişi geriye düşmez ve listeler birbirini dışlar.
      if (replaced.has(part)) {
        resultCounts.replaced += 1;
        outcomes.push({ part, status: 'replaced' });
        continue;
      }
      if (outcome === 'replaced') {
        localPainted.delete(part);
        painted.delete(part);
        replaced.add(part);
      } else if (outcome === 'painted' && !painted.has(part)) {
        localPainted.delete(part);
        painted.add(part);
      } else if (outcome === 'local_paint' && !painted.has(part)) {
        localPainted.add(part);
      }
      const finalOutcome = replaced.has(part) ? 'replaced' : painted.has(part) ? 'painted' : 'local_paint';
      resultCounts[finalOutcome] += 1;
      outcomes.push({ part, status: finalOutcome });
    }

    await ctx.db.patch(condition._id, {
      damagedParts: [],
      damageSeverityByPart: {},
      repairCost: 0,
      damageClass: 'none',
      ...(condition.structuralCondition === 'damaged' ? { structuralCondition: 'repaired' as const } : {}),
      ...(condition.permanentHistory && condition.airbagStatus === 'deployed' ? { airbagStatus: 'repaired' } : {}),
      ...(condition.drivability === 'requires_repair' ? { drivability: 'drivable' as const } : {}),
      repairAttemptVersion: damageVersion,
      repairAttemptOutcome: 'success',
      scrapOffer: undefined,
      localPaintedParts: [...localPainted],
      paintedParts: [...painted],
      replacedParts: [...replaced],
    });
    await setVehicleConditionAvailability(ctx, vehicle.gameId, {
      damagedParts: [],
      damageVersion,
      repairAttemptVersion: damageVersion,
      repairAttemptOutcome: 'success',
    });

    // Log olayı
    await ctx.db.insert('vehicleEvents', {
      vehicleGameId: vehicle.gameId,
      playerId: player._id,
      type: 'maintenance',
      title: 'Araç Tamir Edildi',
      description: `${cost.toLocaleString('tr-TR')} TL karşılığında araçtaki hasarlar onarıldı: ${resultCounts.local_paint} lokal boyalı, ${resultCounts.painted} boyalı, ${resultCounts.replaced} değişen parça.`,
      location: player.city,
      createdAt: Date.now()
    });

    return {
      status: 'success' as const,
      cost,
      outcomes,
      totals: {
        localPainted: resultCounts.local_paint,
        painted: resultCounts.painted,
        replaced: resultCounts.replaced,
      },
      successChance,
    };
  }
});

export const requestScrapOffer = mutation({
  args: { vehicleGameId: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Yalnızca hasarlı araçlar hurdacıya satılabilir.');
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const isHeavilyDamaged = damageClass === 'heavy' || damageClass === 'total_loss';
    if (!isHeavilyDamaged) {
      throw new Error('Aracın hasarı yeterince ağır değil. Sadece pert veya ağır hasarlı araçları hurdacıya satabilirsiniz.');
    }

    if (isPartsOnlyDamage(condition)) {
      const scrapOffer = partsOnlyScrapPrice(vehicle.marketValue);
      if (condition.scrapOffer !== scrapOffer) await ctx.db.patch(condition._id, { scrapOffer });
      return scrapOffer;
    }

    if (condition.scrapOffer) {
      return condition.scrapOffer;
    }

    // Hurda teklifi: Piyasa değerinin %20 ile %40'ı arası, küsuratlı
    const minRatio = SCRAP_ECONOMY.offerMinRate;
    const maxRatio = SCRAP_ECONOMY.offerMaxRate;
    const ratio = minRatio + Math.random() * (maxRatio - minRatio);
    // Küsuratlı fiyat (örneğin son iki hanesi rastgele)
    const baseVal = Math.floor(vehicle.marketValue * ratio);
    const scrapOffer = Math.floor(baseVal / 100) * 100 + Math.floor(Math.random() * 99);

    await ctx.db.patch(condition._id, { scrapOffer });
    return scrapOffer;
  }
});

export const scrapVehicle = mutation({
  args: { vehicleGameId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }
    await assertNoBrokerageSaleLock(ctx, vehicle.gameId);
    if (vehicle.collectibleOnly) throw new Error('Koleksiyonluk araç hurdalığa satılamaz.');

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Yalnızca hasarlı araçlar hurdacıya satılabilir.');
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const isHeavilyDamaged = damageClass === 'heavy' || damageClass === 'total_loss';
    if (!isHeavilyDamaged) {
      throw new Error('Aracın hasarı yeterince ağır değil. Sadece pert veya ağır hasarlı araçları hurdacıya satabilirsiniz.');
    }

    const partsOnly = isPartsOnlyDamage(condition);
    const scrapOwnerId = partsOnly ? 'system-scrap-parts' : 'system-scrap';
    const scrapOwnerName = partsOnly ? 'Hurdalık · Parçalama' : 'Hurdalık';
    let scrapPrice = 0;
    if (partsOnly) {
      scrapPrice = partsOnlyScrapPrice(vehicle.marketValue);
    } else if (condition.scrapOffer) {
      scrapPrice = condition.scrapOffer;
    } else {
      // Hızlı sat (teklif alınmamışsa) piyasa değerinin %30'u
      scrapPrice = Math.floor(vehicle.marketValue * SCRAP_ECONOMY.quickSaleRate);
    }

    // Bakiyeyi artır
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance + scrapPrice });
    const now = Date.now();
    await insertTransactionWithMetrics(ctx, {
      listingGameId: `SCRAP-${vehicle.gameId}`,
      vehicleGameId: vehicle.gameId,
      buyerType: 'system', buyerId: scrapOwnerId, buyerName: scrapOwnerName,
      sellerType: 'player', sellerId: player._id, sellerName: player.displayName,
      price: scrapPrice, source: 'scrap',
      sellerAccounting: { acquisition: vehicle.lastSalePrice, saleFees: 0, proceeds: scrapPrice, margin: scrapPrice - vehicle.lastSalePrice },
      scrapDisposition: partsOnly ? 'parts' : 'resale',
      vehicleTitle: `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`,
      vehicleBrand: vehicle.brand,
      vehiclePhotoStorageId: vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId,
      completedAt: now,
    });

    // Sistemin hurda alım giderini güncelle
    await updateSystemStats(ctx, { scrapExpense: scrapPrice });

    // Aracı hurdalığa aktar; önceki sahiplik dönemini olay tablosunda kapat,
    // yeni sistem dönemini ekle ve sınırlı legacy history'yi geri al.
    const ownershipHistory = await recordOwnershipTransition(ctx, {
      vehicle,
      eventKey: `${vehicle.gameId}:scrap:${crypto.randomUUID()}`,
      ownerType: 'system',
      ownerId: scrapOwnerId,
      ownerName: scrapOwnerName,
      acquiredAt: now,
      acquiredPrice: scrapPrice,
      source: 'scrap',
    });
    await recordVehicleOwnershipChange(ctx, vehicle, {
      ownerType: 'system', ownerId: scrapOwnerId,
      deletionArchiveState: partsOnly ? 'pool' : undefined,
    });
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system',
      ownerId: scrapOwnerId,
      ownerName: scrapOwnerName,
      ownershipSummaryVersion: 1,
      ownershipEventsVersion: 1,
      ownershipHistory,
      ...(partsOnly ? {
        deletionArchiveState: 'pool' as const,
        deletionArchivedAt: now,
        eligibleForReplenishment: false,
      } : {}),
    });
    await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
    await markVehicleScrapHistory(ctx, vehicle.gameId);

    // İlan varsa pasif yap
    const activeListings = await ctx.db
      .query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'))
      .take(2);

    for (const listing of activeListings) {
      await setListingStatus(ctx, listing._id, 'closed');
    }

    // Başarısız tamirden çıkan araç parçalanır; hiçbir koşulda yeniden ilana çıkmaz.
    if (partsOnly) {
      await ctx.db.insert('vehicleEvents', {
        vehicleGameId: vehicle.gameId,
        playerId: player._id,
        type: 'milestone',
        title: 'Parçalık Olarak Hurdalığa Satıldı',
        description: `Başarısız tamirden sonra araç ${scrapPrice.toLocaleString('tr-TR')} TL parça bedeliyle hurdalığa satıldı ve kalıcı olarak piyasadan çıkarıldı.`,
        location: player.city,
        createdAt: now,
      });
      return null;
    }

    // Normal ağır/pert araç hurdalıkta %30 eklenerek yeniden satışa çıkar.
    const scrapListingPrice = Math.floor(scrapPrice * (1 + SCRAP_ECONOMY.resaleMarkupRate));
    const bodyParts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
    for (const part of condition.localPaintedParts ?? []) if (part in bodyParts) bodyParts[part] = 'local_paint';
    for (const part of condition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
    for (const part of condition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';
    for (const part of condition.damagedParts ?? []) if (part in bodyParts) bodyParts[part] = 'damaged';
    const scrapDescription = 'Bu araç ağır hasar kayıtlıdır ve hurdalık tarafından satılmaktadır. Tamir edip kullanabilir veya parçalayabilirsiniz.';
    const baseScrapListingId = `LST-SCRAP-${vehicle.gameId.substring(4)}`;
    const previousScrapListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', baseScrapListingId))
      .first();
    const scrapListingGameId = previousScrapListing
        ? `${baseScrapListingId}-${crypto.randomUUID().slice(0, 8)}`
        : baseScrapListingId;
    await ctx.db.insert('listings', {
      gameId: scrapListingGameId,
      vehicleGameId: vehicle.gameId,
      brand: vehicle.brand,
      model: vehicle.model,
      trim: vehicle.trim,
      year: vehicle.year,
      mileage: vehicle.mileage,
      price: scrapListingPrice,
      location: 'Sistem Hurdalığı',
      sellerType: 'system',
      sellerId: 'system-scrap',
      sellerName: 'Hurdalık',
      sellerRating: 5.0,
      status: 'active',
      fuel: vehicle.fuel,
      transmission: vehicle.transmission,
      color: vehicle.color,
      category: 'scrap',
      conditionCategory: vehicle.category,
      categoryLabel: 'Hurda Araçlar',
      bodyType: vehicle.bodyType,
      model3d: vehicle.model3d,
      usageLabel: vehicle.usageLabel,
      description: scrapDescription,
      rarity: vehicle.rarity,
      specialName: vehicle.specialName,
      serialNumber: vehicle.serialNumber,
      mediaCount: vehicle.mediaCount,
      specifications: vehicle.specifications,
      sellerDeclaration: {
        bodyParts,
        damageRecordClaim: condition.damageRecord,
        airbagClaim: condition.airbagStatus,
        description: scrapDescription,
      },
      postedAtLabel: 'Az önce',
      publishedAt: now,
      searchTokens: buildListingSearchTokens([
        scrapListingGameId, vehicle.gameId, vehicle.brand, vehicle.model, vehicle.trim,
        vehicle.year, vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
        'Hurda Araçlar', vehicle.bodyType, 'Sistem Hurdalığı', 'Hurdalık',
        vehicle.specialName, vehicle.serialNumber,
      ]),
    });
    await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, 'scrap', 'system');

    // Log olayı
    await ctx.db.insert('vehicleEvents', {
      vehicleGameId: vehicle.gameId,
      playerId: player._id,
      type: 'milestone',
      title: 'Hurdaya Satıldı',
      description: `Araç ağır hasar sebebiyle ${scrapPrice.toLocaleString('tr-TR')} TL bedel ile hurdacıya satıldı.`,
      location: player.city,
      createdAt: now
    });
    return null;
  }
});

// Backward-compatible empty response for builds containing the removed history tab.
export const eventsPaged = query({
  args: { vehicleGameId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vehicleEventValidator),
  handler: async () => ({ page: [], isDone: true, continueCursor: '' }),
});

export const myVehicleEventsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vehicleEventValidator.extend({
    vehicle: v.object({
      brand: v.string(),
      model: v.string(),
      gameId: v.string(),
      photoUrls: v.array(v.string()),
      category: v.optional(v.string()),
      categoryLabel: v.optional(v.string()),
    }),
    isDamaged: v.boolean(),
    repairCost: v.number(),
    damageClass: damageClassValidator,
    canScrap: v.boolean(),
    partsOnly: v.boolean(),
    damagedParts: v.array(v.string()),
  })),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const eventResult = await ctx.db
      .query('vehicleEvents')
      .withIndex('by_playerId_and_createdAt', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const vehicleGameIds = [...new Set(eventResult.page.map((event) => event.vehicleGameId))];
    const vehicles = (await Promise.all(vehicleGameIds.map((gameId) => ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
      .unique()))).filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(vehicle));

    const [conditions, latestAccidents] = await Promise.all([
      Promise.all(vehicles.map((vehicle) =>
        ctx.db
          .query('vehicleConditions')
          .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
          .unique()
      )),
      Promise.all(vehicles.map((vehicle) => ctx.db
        .query('vehicleEvents')
        .withIndex('by_vehicle_type', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('type', 'accident'))
        .order('desc')
        .first())),
    ]);
    const conditionMap = new Map(vehicles.map((v, i) => [v.gameId, conditions[i]]));
    const latestAccidentMap = new Map(vehicles.map((vehicle, index) => [vehicle.gameId, latestAccidents[index]]));
    const vehicleMap = new Map(vehicles.map((vehicle) => [vehicle.gameId, vehicle]));
    const eventIds = eventResult.page.map((event) => event._id);
    const hiddenRows = await Promise.all(eventIds.map((eventId) => ctx.db
      .query('hiddenVehicleEvents')
      .withIndex('by_player_and_event', (q) => q.eq('playerId', player._id).eq('eventId', eventId))
      .unique()));
    const hiddenEventIds = new Set(hiddenRows.flatMap((entry) => entry ? [entry.eventId] : []));

    const photos = await resolveVehiclePhotos(ctx, vehicles);

    const eventsWithContext = [];
    for (const ev of eventResult.page) {
      const v = vehicleMap.get(ev.vehicleGameId);
      if (!v || v.ownerId !== player._id || v.deletionArchiveState || hiddenEventIds.has(ev._id)) continue;
      const clientV = toClientVehicle(v, photos.get(v.gameId), player._id);
      const cond = conditionMap.get(v.gameId);
      const isDamaged = cond && cond.damagedParts && cond.damagedParts.length > 0;
      const rawRepairCost = cond?.repairCost || 0;
      const repairCost = isDamaged ? effectiveRepairCost(v, cond?.repairCost) : 0;
      const latestAccident = latestAccidentMap.get(v.gameId);
      const damageClass = cond
        ? inferDamageClass({
            storedClass: cond.damageClass,
            latestAccidentSeverity: latestAccident?.accidentSeverity,
            damagedPartCount: cond.damagedParts?.length ?? 0,
            repairCost: rawRepairCost,
            marketValue: v.marketValue,
          })
        : 'none';
      eventsWithContext.push({
        ...ev,
        vehicle: { brand: clientV.brand, model: clientV.model, gameId: clientV.id, photoUrls: clientV.photoUrls, category: clientV.category, categoryLabel: clientV.categoryLabel },
        isDamaged: Boolean(isDamaged && latestAccident?._id === ev._id),
        repairCost,
        damageClass,
        canScrap: damageClass === 'heavy' || damageClass === 'total_loss',
        partsOnly: cond ? isPartsOnlyDamage(cond) : false,
        damagedParts: ev.type === 'accident'
          ? damagedPartsForEvent(ev.description, ev.damagedParts)
          : [],
      });
    }

    return { ...eventResult, page: eventsWithContext };
  },
});

export const myGarageConditionsForVehicles = query({
  args: { vehicleGameIds: v.array(v.string()) },
  returns: v.array(v.object({
    gameId: v.string(),
    hasDamage: v.optional(v.boolean()),
    repairCost: v.number(),
    damageClass: damageClassValidator,
    canScrap: v.boolean(),
  })),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.vehicleGameIds.length > 50) throw new Error('Tek istekte en fazla 50 araç sorgulanabilir.');
    const vehicles = (await Promise.all(args.vehicleGameIds.map((gameId) =>
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique()
    ))).filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(vehicle) && vehicle!.ownerId === player._id);

    const conditions = await Promise.all(
      vehicles.map((v) =>
        ctx.db
          .query('vehicleConditions')
          .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', v.gameId))
          .unique()
      )
    );

    return vehicles.map((v, i) => {
      const cond = conditions[i];
      const hasDamage = Boolean(cond?.damagedParts?.length);
      const damageClass = cond
        ? inferDamageClass({
            storedClass: cond.damageClass,
            damagedPartCount: cond.damagedParts?.length ?? 0,
            repairCost: cond.repairCost ?? 0,
            marketValue: v.marketValue,
          })
        : 'none';
      return {
        gameId: v.gameId,
        hasDamage,
        repairCost: hasDamage ? effectiveRepairCost(v, cond?.repairCost) : 0,
        damageClass,
        canScrap: damageClass === 'heavy' || damageClass === 'total_loss',
      };
    });
  },
});

export const getVehicleScrapInfo = query({
  args: { vehicleGameId: v.string() },
  returns: v.union(v.null(), v.object({
    vehicle: clientVehicleValidator,
    marketValue: v.number(),
    damagedParts: v.array(v.string()),
    bodyParts: v.record(v.string(), v.string()),
    damageRecord: v.number(),
    damageRecordKnown: v.optional(v.boolean()),
    repairCost: v.number(),
    scrapOffer: v.union(v.number(), v.null()),
    baseScrapPrice: v.number(),
    damageClass: damageClassValidator,
    repairSuccessChance: v.number(),
    partsOnly: v.boolean(),
  })),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      return null;
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      return null;
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    if (damageClass !== 'heavy' && damageClass !== 'total_loss') return null;

    const photos = await resolveVehiclePhotos(ctx, [vehicle]);
    const clientV = toClientVehicle(vehicle, photos.get(vehicle.gameId), player?._id);

    return {
      vehicle: clientV,
      marketValue: vehicle.marketValue,
      damagedParts: condition.damagedParts,
      bodyParts: (() => {
        const parts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
        for (const part of condition.localPaintedParts ?? []) if (part in parts) parts[part] = 'local_paint';
        for (const part of condition.paintedParts) if (part in parts) parts[part] = 'painted';
        for (const part of condition.replacedParts) if (part in parts) parts[part] = 'replaced';
        for (const part of condition.damagedParts ?? []) if (part in parts) parts[part] = 'damaged';
        return parts;
      })(),
      damageRecord: condition.damageRecord,
      damageRecordKnown: condition.damageRecordKnown,
      repairCost: effectiveRepairCost(vehicle, condition.repairCost),
      scrapOffer: condition.scrapOffer || null,
      baseScrapPrice: isPartsOnlyDamage(condition)
        ? partsOnlyScrapPrice(vehicle.marketValue)
        : Math.floor(vehicle.marketValue * SCRAP_ECONOMY.quickSaleRate),
      damageClass,
      repairSuccessChance: damageClass === 'total_loss'
        ? totalLossRepairChance(condition.damagedParts.length)
        : 100,
      partsOnly: isPartsOnlyDamage(condition),
    };
  }
});

export const resolveSearchId = query({
  args: { searchId: v.string() },
  returns: v.union(
    v.object({ status: v.literal('not_found') }),
    v.object({ status: v.literal('listed'), listingGameId: v.string() }),
    v.object({ status: v.literal('owned'), vehicleGameId: v.string() }),
    v.object({ status: v.literal('other_player'), ownerName: v.string() }),
    v.object({ status: v.literal('system') }),
  ),
  handler: async (ctx, args) => {
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.searchId.trim().toUpperCase()))
      .unique();

    if (!vehicle) {
      return { status: 'not_found' as const };
    }

    const activeListing = await ctx.db
      .query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'))
      .first();

    if (activeListing) {
      return { status: 'listed' as const, listingGameId: activeListing.gameId };
    }

    const player = await currentPlayer(ctx);

    if (player && vehicle.ownerId === player._id) {
      return { status: 'owned' as const, vehicleGameId: vehicle.gameId };
    }

    if (vehicle.ownerType === 'player') {
      return { status: 'other_player' as const, ownerName: vehicle.ownerName };
    }

    return { status: 'system' as const };
  },
});
