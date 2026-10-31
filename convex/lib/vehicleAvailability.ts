import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { galleryDealCancellationFee } from './galleryDealCancellation';
import { adjustActiveListedVehicleCount, adjustGalleryInspectionSharedStats } from './metrics';

type AvailabilityOptions = {
  ignoreGalleryDealId?: Id<'galleryDeals'>;
  ignoreTradeOfferId?: Id<'tradeOffers'>;
};

type Availability = NonNullable<Doc<'vehicles'>['availability']>;

export async function hasBrokerageSaleLock(ctx: QueryCtx | MutationCtx, vehicleGameId: string) {
  const lock = await ctx.db.query('brokerageSaleLocks')
    .withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', vehicleGameId)).unique();
  return Boolean(lock?.active && lock.expiresAt > Date.now());
}

export async function assertNoBrokerageSaleLock(ctx: QueryCtx | MutationCtx, vehicleGameId: string) {
  if (await hasBrokerageSaleLock(ctx, vehicleGameId)) {
    throw new Error('Bu araç Simsarlık satış görüşmesinde; önce görüşmeyi bitirin.');
  }
}

async function loadVehicle(ctx: MutationCtx, vehicleGameId: string) {
  const vehicle = await ctx.db.query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId))
    .unique();
  if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
  return vehicle;
}

/** Repair one legacy vehicle lazily; the bulk migration performs the same work. */
export async function ensureVehicleAvailability(ctx: MutationCtx, vehicleGameId: string) {
  const vehicle = await loadVehicle(ctx, vehicleGameId);
  if (vehicle.availabilityVersion === 1 && vehicle.availability) return { vehicle, availability: vehicle.availability };
  const now = Date.now();
  const [listing, pendingDeal, counteredDeal, pendingTrade, counteredTrade, condition] = await Promise.all([
    ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'active')).first(),
    ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'pending').eq('initiatedBy', 'seller')).first(),
    ctx.db.query('galleryDeals').withIndex('by_vehicle_status_initiatedBy', (q) => q.eq('vehicleGameId', vehicleGameId).eq('status', 'countered').eq('initiatedBy', 'seller')).first(),
    // Süresi geçmiş teklifler indekste önce gelebilir; expiresAt indeksiyle
    // yalnız geçerli (unexpired) teklifi hedefli okuruz.
    ctx.db.query('tradeOffers').withIndex('by_offeredVehicle_status_expiresAt', (q) => q.eq('offeredVehicleGameId', vehicleGameId).eq('status', 'pending').gt('expiresAt', now)).first(),
    ctx.db.query('tradeOffers').withIndex('by_offeredVehicle_status_expiresAt', (q) => q.eq('offeredVehicleGameId', vehicleGameId).eq('status', 'countered').gt('expiresAt', now)).first(),
    ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).first(),
  ]);
  const deal = pendingDeal ?? counteredDeal;
  const trade = pendingTrade ?? counteredTrade;
  const availability: Availability = {
    activeListingGameId: listing?.gameId,
    activeGalleryDealId: deal?._id,
    activeGalleryName: deal?.galleryName,
    activeGalleryStatus: deal?.status === 'pending' || deal?.status === 'countered' ? deal.status : undefined,
    activeGalleryMode: deal?.mode,
    activeGalleryPrice: deal ? (deal.status === 'countered' ? deal.counterPrice ?? deal.price : deal.price) : undefined,
    activeGalleryCommissionRate: deal ? (deal.status === 'countered' ? deal.counterCommissionRate ?? deal.commissionRate : deal.commissionRate) : undefined,
    activeGalleryCancellationFee: deal ? galleryDealCancellationFee(deal) : undefined,
    activeTradeOfferId: trade?._id,
    activeTradeExpiresAt: trade?.expiresAt,
    hasUnrepairedDamage: (condition?.damagedParts?.length ?? 0) > 0,
    partsOnly: Boolean(condition && condition.repairAttemptOutcome === 'failed' && condition.repairAttemptVersion === (condition.damageVersion ?? 0)),
    hasScrapHistory: Boolean(vehicle.availability?.hasScrapHistory) || vehicle.ownerId === 'system-scrap' || vehicle.ownerId === 'system-scrap-parts'
      || vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap' || record.ownerId === 'system-scrap-parts'),
    updatedAt: now,
  };
  await ctx.db.patch(vehicle._id, { availabilityVersion: 1, availability });
  return { vehicle: { ...vehicle, availabilityVersion: 1, availability }, availability };
}

async function patchAvailability(ctx: MutationCtx, vehicleGameId: string, patch: Partial<Availability>) {
  // Reaktif güncelleme: ilan/anlaşma/takas/kondisyon değiştiğinde çağrılır.
  // Araç belgesi (silme/arşiv sırasında) çoktan gitmişse yazacak bir yer yok;
  // sessizce çık ki ilan kapatma/yenileme akışı çökmesin.
  const vehicle = await ctx.db.query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId))
    .unique();
  if (!vehicle) return;
  const { availability } = await ensureVehicleAvailability(ctx, vehicleGameId);
  await ctx.db.patch(vehicle._id, {
    availabilityVersion: 1,
    availability: { ...availability, ...patch, updatedAt: Date.now() },
  });
}

export async function setVehicleListingAvailability(ctx: MutationCtx, vehicleGameId: string, listingGameId?: string) {
  // İlan kapanırken araç hesap silme/arşivleme tarafından daha önce kaldırılmış
  // olabilir. Eski davranış gibi ilan akışını durdurmadan sessizce çık.
  const vehicle = await ctx.db.query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', vehicleGameId))
    .unique();
  if (!vehicle) return;
  const { availability } = await ensureVehicleAvailability(ctx, vehicleGameId);
  const wasListed = Boolean(availability.activeListingGameId);
  const willBeListed = Boolean(listingGameId);
  if (
    vehicle.garageCapacityVersion === 1
    && vehicle.ownerType === 'player'
    && vehicle.deletionArchiveState === undefined
    && wasListed !== willBeListed
  ) {
    await adjustActiveListedVehicleCount(
      ctx,
      vehicle.ownerId as Id<'players'>,
      willBeListed ? 1 : -1,
    );
  }
  await ctx.db.patch(vehicle._id, {
    availabilityVersion: 1,
    availability: { ...availability, activeListingGameId: listingGameId, updatedAt: Date.now() },
  });
}

export async function setVehicleGalleryAvailability(
  ctx: MutationCtx,
  vehicleGameId: string,
  deal?: Doc<'galleryDeals'>,
) {
  await patchAvailability(ctx, vehicleGameId, deal && deal.initiatedBy === 'seller'
    && (deal.status === 'pending' || deal.status === 'countered') ? {
    activeGalleryDealId: deal._id,
    activeGalleryName: deal.galleryName,
    activeGalleryStatus: deal.status,
    activeGalleryMode: deal.mode,
    activeGalleryPrice: deal.status === 'countered' ? deal.counterPrice ?? deal.price : deal.price,
    activeGalleryCommissionRate: deal.status === 'countered' ? deal.counterCommissionRate ?? deal.commissionRate : deal.commissionRate,
    activeGalleryCancellationFee: galleryDealCancellationFee(deal),
  } : {
    activeGalleryDealId: undefined,
    activeGalleryName: undefined,
    activeGalleryStatus: undefined,
    activeGalleryMode: undefined,
    activeGalleryPrice: undefined,
    activeGalleryCommissionRate: undefined,
    activeGalleryCancellationFee: undefined,
  });
}

export async function setVehicleTradeAvailability(
  ctx: MutationCtx,
  vehicleGameId: string,
  offer?: Pick<Doc<'tradeOffers'>, '_id' | 'status' | 'expiresAt'>,
) {
  const active = offer && (offer.status === 'pending' || offer.status === 'countered') && offer.expiresAt > Date.now();
  await patchAvailability(ctx, vehicleGameId, active ? {
    activeTradeOfferId: offer._id,
    activeTradeExpiresAt: offer.expiresAt,
  } : { activeTradeOfferId: undefined, activeTradeExpiresAt: undefined });
}

export async function setVehicleConditionAvailability(
  ctx: MutationCtx,
  vehicleGameId: string,
  condition: Pick<Doc<'vehicleConditions'>, 'damagedParts' | 'damageVersion' | 'repairAttemptVersion' | 'repairAttemptOutcome' | 'drivability'>,
) {
  const listing = await ctx.db.query('listings').withIndex('by_vehicle_status', q =>
    q.eq('vehicleGameId', vehicleGameId).eq('status', 'active')).first();
  if (listing?.inspectionShared) {
    await adjustGalleryInspectionSharedStats(ctx, listing, false);
    await ctx.db.patch(listing._id, { inspectionShared: false });
  }
  await patchAvailability(ctx, vehicleGameId, {
    hasUnrepairedDamage: (condition.damagedParts?.length ?? 0) > 0,
    partsOnly: condition.drivability === 'scrap' || (condition.repairAttemptOutcome === 'failed' && condition.repairAttemptVersion === (condition.damageVersion ?? 0)),
  });
}

export async function markVehicleScrapHistory(ctx: MutationCtx, vehicleGameId: string) {
  await patchAvailability(ctx, vehicleGameId, { hasScrapHistory: true });
}

/** One vehicle lookup replaces the former five commercial lock queries. */
export async function assertVehicleAvailable(ctx: MutationCtx, vehicleGameId: string, options: AvailabilityOptions = {}) {
  const { vehicle, availability } = await ensureVehicleAvailability(ctx, vehicleGameId);
  await assertNoBrokerageSaleLock(ctx, vehicleGameId);
  if (vehicle.tkTokenPurchasedAt) throw new Error('TK Jetonu koleksiyon aracı satılamaz veya takas edilemez.');
  if (availability.activeListingGameId) throw new Error('Bu araç aktif bir satış ilanında; önce ilanı kaldırın.');
  if (availability.activeGalleryDealId && availability.activeGalleryDealId !== options.ignoreGalleryDealId) {
    throw new Error('Bu araç için devam eden bir galeri anlaşması var.');
  }
  if (availability.activeTradeOfferId
    && availability.activeTradeOfferId !== options.ignoreTradeOfferId
    && (availability.activeTradeExpiresAt ?? Number.POSITIVE_INFINITY) > Date.now()) {
    throw new Error('Bu araç devam eden bir takas teklifinde kullanılıyor.');
  }
  return { vehicle, availability };
}

export function availabilityEligibility(vehicle: Pick<Doc<'vehicles'>, 'availabilityVersion' | 'availability'>, now: number) {
  const state = vehicle.availabilityVersion === 1 ? vehicle.availability : undefined;
  // Legacy rows remain usable while the cursor backfill advances. Mutations
  // still call ensureVehicleAvailability before accepting an operation.
  if (!state) return 'eligible' as const;
  if (state.activeListingGameId) return 'listed' as const;
  if (state.hasUnrepairedDamage) return 'damaged' as const;
  if (state.activeGalleryDealId) return 'gallery_deal' as const;
  if (state.activeTradeOfferId && (state.activeTradeExpiresAt ?? Number.POSITIVE_INFINITY) > now) return 'trade_offer' as const;
  return 'eligible' as const;
}
