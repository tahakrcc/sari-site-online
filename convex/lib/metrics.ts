import { addMetricDeltas, zeroSystemMetrics } from './shardedMetrics';
import { galleryProgression, materializeGalleryProgression } from '../../shared/galleryProgression';
import { syncListingGalleryFields } from './galleryDenorm';
import { vehicleModelSlug } from '../../data/catalog';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { insertOwnershipEvent } from './vehicleOwnershipEvents';
import { recordWeeklyMissionTransaction } from './weeklyMissionMetrics';
import { recordWeeklyBrandPurchase } from './weeklyBrandCore';
import { recordBrokerageResale } from './brokerageCosts';
import { buildSearchText } from '../../shared/search';
import { wantedVehicleKey } from '../../shared/wantedMatching';
import { isDirectoryEligiblePlayer } from './playerDirectory';
import { recordFirstPurchase } from './playerJourney';
import { hasUnlimitedMoney } from '../../shared/economyPrivileges';
import { brandMarketSaleWeight, recordBrandMarketSale } from './brandMarketActivity';

/** Garaj araması için normalize metin (marka/model/trim/yıl sabit olduğundan tek sefer yazılır). */
export function vehicleSearchText(
  vehicle: Pick<Doc<'vehicles'>, 'brand' | 'model' | 'trim' | 'year'>
    & Partial<Pick<Doc<'vehicles'>, 'gameId' | 'categoryLabel'>>,
): string {
  return buildSearchText([
    vehicle.brand, vehicle.model, vehicle.trim, vehicle.year, vehicle.gameId, vehicle.categoryLabel,
  ]);
}

type NewTransaction = Omit<Doc<'transactions'>, '_id' | '_creationTime'>;
type NewVehicle = Omit<Doc<'vehicles'>, '_id' | '_creationTime'>;

const zeroGalleryStats = (
  galleryOwnerId: Id<'players'>,
): Omit<Doc<'galleryStats'>, '_id' | '_creationTime'> => ({
  galleryOwnerId,
  activeListingCount: 0,
  inspectionSharedActiveListingCount: 0,
  acceptedDealCount: 0,
  rejectedDealCount: 0,
  cancelledDealCount: 0,
  expiredDealCount: 0,
  totalSalesCount: 0,
  totalRevenue: 0,
  totalCommission: 0,
  updatedAt: Date.now(),
});

export async function setReleaseBackfillReady(
  ctx: MutationCtx,
  field: 'listingSearchReadyAt' | 'vehicleSearchReadyAt' | 'wantedMatchReadyAt' | 'directorySearchReadyAt' | 'gallerySearchReadyAt' | 'refundedPromotionsReadyAt',
  ready: boolean,
): Promise<void> {
  const existing = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
  if (existing) await ctx.db.patch(existing._id, { [field]: ready ? Date.now() : undefined });
  else if (ready) await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), [field]: Date.now() });
}

export function metricsDayKey(now: number): string {
  return new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function galleryOwnerForListing(
  listing: Pick<Doc<'listings'>, 'sellerType' | 'sellerId' | 'listedByGalleryId' | 'galleryName' | 'hideGallery'>,
): Id<'players'> | null {
  if (listing.listedByGalleryId) return listing.listedByGalleryId;
  if (listing.sellerType === 'player' && listing.galleryName && !listing.hideGallery) {
    return listing.sellerId as Id<'players'>;
  }
  return null;
}

async function galleryStatsRow(ctx: MutationCtx, galleryOwnerId: Id<'players'>) {
  return await ctx.db
    .query('galleryStats')
    .withIndex('by_galleryOwnerId', (q) => q.eq('galleryOwnerId', galleryOwnerId))
    .unique();
}

export async function adjustListingFavoriteCount(
  ctx: MutationCtx,
  listingGameId: string,
  delta: 1 | -1,
): Promise<void> {
  const row = await ctx.db
    .query('listingStats')
    .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
    .unique();
  if (row) {
    await ctx.db.patch(row._id, { favoriteCount: Math.max(0, (row.favoriteCount ?? 0) + delta) });
  } else if (delta > 0) {
    await ctx.db.insert('listingStats', {
      listingGameId,
      viewCount: 0,
      favoriteCount: 1,
      lastViewedAt: 0,
    });
  }
}

export async function adjustGalleryActiveListingStats(
  ctx: MutationCtx,
  listing: Pick<Doc<'listings'>, 'sellerType' | 'sellerId' | 'listedByGalleryId' | 'galleryName' | 'hideGallery' | 'inspectionShared'>,
  delta: 1 | -1,
): Promise<void> {
  const galleryOwnerId = galleryOwnerForListing(listing);
  if (!galleryOwnerId) return;
  const existing = await galleryStatsRow(ctx, galleryOwnerId);
  const current = existing ?? zeroGalleryStats(galleryOwnerId);
  const next = {
    activeListingCount: Math.max(0, current.activeListingCount + delta),
    inspectionSharedActiveListingCount: Math.max(
      0,
      current.inspectionSharedActiveListingCount + (listing.inspectionShared ? delta : 0),
    ),
    updatedAt: Date.now(),
  };
  if (existing) await ctx.db.patch(existing._id, next);
  else await ctx.db.insert('galleryStats', { ...current, ...next });
}

export async function adjustGalleryInspectionSharedStats(
  ctx: MutationCtx,
  listing: Pick<Doc<'listings'>, 'sellerType' | 'sellerId' | 'listedByGalleryId' | 'galleryName' | 'hideGallery' | 'inspectionShared' | 'status'>,
  shared: boolean,
): Promise<void> {
  if (listing.status !== 'active' || Boolean(listing.inspectionShared) === shared) return;
  const galleryOwnerId = galleryOwnerForListing(listing);
  if (!galleryOwnerId) return;
  const existing = await galleryStatsRow(ctx, galleryOwnerId);
  const current = existing ?? zeroGalleryStats(galleryOwnerId);
  const next = {
    inspectionSharedActiveListingCount: Math.max(
      0,
      current.inspectionSharedActiveListingCount + (shared ? 1 : -1),
    ),
    updatedAt: Date.now(),
  };
  if (existing) await ctx.db.patch(existing._id, next);
  else await ctx.db.insert('galleryStats', { ...current, ...next });
}

export async function recordGalleryDealOutcome(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
  outcome: 'accepted' | 'rejected' | 'cancelled' | 'expired',
): Promise<void> {
  const existing = await galleryStatsRow(ctx, galleryOwnerId);
  const current = existing ?? zeroGalleryStats(galleryOwnerId);
  const field = outcome === 'accepted'
    ? 'acceptedDealCount'
    : outcome === 'rejected'
      ? 'rejectedDealCount'
      : outcome === 'cancelled'
        ? 'cancelledDealCount'
        : 'expiredDealCount';
  const next = { [field]: current[field] + 1, updatedAt: Date.now() };
  if (existing) await ctx.db.patch(existing._id, next);
  else await ctx.db.insert('galleryStats', { ...current, ...next });
}

export async function adjustSystemMetrics(
  ctx: MutationCtx,
  deltas: Partial<Record<
    'totalPlayers' | 'totalAdmins' | 'totalGalleries' | 'totalVehicles' | 'playerOwnedVehicles'
    | 'activeListings' | 'systemListings' | 'openReports' | 'moneySupply'
    | 'transactionsTotal' | 'totalTradeVolume',
    number
  >>,
): Promise<void> {
  await addMetricDeltas(ctx, 'global', deltas);
}

export async function recordPlayerBalanceChange(
  ctx: MutationCtx,
  previousBalance: number,
  nextBalance: number,
): Promise<void> {
  const delta = nextBalance - previousBalance;
  if (delta !== 0) await adjustSystemMetrics(ctx, { moneySupply: delta });
}

export async function patchPlayerWithMetrics(
  ctx: MutationCtx,
  player: Pick<Doc<'players'>, '_id' | 'balance'>,
  patch: Partial<Doc<'players'>>,
): Promise<void> {
  if (patch.balance !== undefined) {
    const currentPlayer = await ctx.db.get(player._id);
    if (currentPlayer && hasUnlimitedMoney(currentPlayer)) {
      // admin_tk yönetim paneli sahibinin oyun ekonomisi sanal ve sınırsızdır. Gelir veya gider
      // işlemleri gerçek bakiye alanını değiştirmez; böylece para arzı
      // metriklerine de yapay bir tutar eklenmez.
      const { balance: _ignoredBalance, ...rest } = patch;
      patch = rest;
    }
  }
  let refreshGallery = false;
  if (patch.level !== undefined || patch.successfulSaleCount !== undefined || patch.reputationRating !== undefined || patch.gallery !== undefined) {
    const current = await ctx.db.get(player._id);
    if (current) {
      const oldGallery = current.gallery ? { ...current.gallery, ...materializeGalleryProgression(current) } : undefined;
      const nextGallery = patch.gallery === undefined ? oldGallery : patch.gallery;
      if (nextGallery) {
        const next = { ...current, ...patch, gallery: nextGallery };
        const state = nextGallery.progressionVersion === 1
          ? materializeGalleryProgression(next)
          : materializeGalleryProgression(current);
        if (oldGallery) state.earnedTierFloor = Math.max(state.earnedTierFloor, galleryProgression({ ...current, gallery: oldGallery }).tier) as typeof state.earnedTierFloor;
        const nextTier = galleryProgression({ ...next, gallery: { ...nextGallery, ...state } }).tier;
        patch = { ...patch, gallery: { ...nextGallery, ...state, earnedTierFloor: nextTier } };
        refreshGallery = !oldGallery || galleryProgression({ ...current, gallery: oldGallery }).tier !== nextTier;
      }
    }
  }
  await ctx.db.patch(player._id, patch);
  if (refreshGallery) await syncListingGalleryFields(ctx, player._id);
  if (patch.balance !== undefined) {
    await recordPlayerBalanceChange(ctx, player.balance, patch.balance);
  }
}

// Oyuncu belgesindeki işaret, sayfalı backfill ile canlı profil/rol geçişlerini
// idempotent kılar. Aynı işlem iki kez işlense bile genel toplam değişmez.
export async function reconcileDirectoryMembership(ctx: MutationCtx, players: Doc<'players'>[]): Promise<number> {
  const changes = players.map((player) => ({ player, eligible: isDirectoryEligiblePlayer(player) }))
    .filter(({ player, eligible }) => (player.directoryCounted === true) !== eligible);
  if (changes.length === 0) return 0;

  const delta = changes.reduce((sum, { eligible }) => sum + (eligible ? 1 : -1), 0);
  await addMetricDeltas(ctx, 'global', { directoryPlayerCount: delta });
  for (const { player, eligible } of changes) await ctx.db.patch(player._id, { directoryCounted: eligible });
  return changes.length;
}

export async function syncDirectoryMembership(ctx: MutationCtx, playerId: Id<'players'>): Promise<void> {
  const player = await ctx.db.get(playerId);
  if (player) await reconcileDirectoryMembership(ctx, [player]);
}

export async function markDirectoryCountReady(ctx: MutationCtx): Promise<void> {
  const existing = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
  const directoryCountReadyAt = Date.now();
  if (existing) {
    await ctx.db.patch(existing._id, {
      directoryPlayerCount: existing.directoryPlayerCount ?? 0,
      directoryCountReadyAt,
    });
  } else {
    await ctx.db.insert('systemMetrics', { ...zeroSystemMetrics(), directoryPlayerCount: 0, directoryCountReadyAt });
  }
}

export async function insertVehicleWithMetrics(
  ctx: MutationCtx,
  vehicle: NewVehicle,
): Promise<Id<'vehicles'>> {
  const now = Date.now();
  const initial = vehicle.ownershipHistory[vehicle.ownershipHistory.length - 1];
  const id = await ctx.db.insert('vehicles', {
    ...vehicle,
    wantedMatchKey: wantedVehicleKey(vehicle.brand, vehicle.model),
    searchText: vehicleSearchText(vehicle),
    ownershipSummaryVersion: 1,
    garageCapacityVersion: 1,
    ownershipEventsVersion: initial ? 1 : undefined,
    availabilityVersion: 1,
    availability: {
      hasUnrepairedDamage: false,
      partsOnly: false,
      hasScrapHistory: vehicle.ownershipHistory.some((record) => record.ownerId === 'system-scrap' || record.ownerId === 'system-scrap-parts'),
      updatedAt: now,
    },
  });
  if (initial) {
    await insertOwnershipEvent(ctx, {
      eventKey: `${vehicle.gameId}:initial:${initial.id}`,
      vehicleGameId: vehicle.gameId,
      record: initial,
      source: 'initial',
    });
  }
  await adjustSystemMetrics(ctx, {
    totalVehicles: 1,
    playerOwnedVehicles: vehicle.ownerType === 'player' ? 1 : 0,
  });
  if (activeVehicleOwner(vehicle)) {
    await adjustActiveOwnedVehicleCount(ctx, vehicle.ownerId as Id<'players'>, 1);
  }
  return id;
}

type VehicleOwnershipState = Pick<
  Doc<'vehicles'>,
  'ownerType' | 'ownerId' | 'deletionArchiveState'
>;

function activeVehicleOwner(vehicle: VehicleOwnershipState): boolean {
  return vehicle.ownerType === 'player' && vehicle.deletionArchiveState === undefined;
}

async function adjustActiveOwnedVehicleCount(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  delta: number,
): Promise<void> {
  if (delta === 0) return;
  const existing = await ctx.db
    .query('vehicleOwnershipSummaries')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .unique();
  const activeOwnedCount = Math.max(0, (existing?.activeOwnedCount ?? 0) + delta);
  if (existing) {
    await ctx.db.patch(existing._id, { activeOwnedCount, updatedAt: Date.now() });
  } else {
    await ctx.db.insert('vehicleOwnershipSummaries', {
      playerId,
      activeOwnedCount,
      updatedAt: Date.now(),
    });
  }
}

export async function adjustActiveListedVehicleCount(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  delta: -1 | 0 | 1,
): Promise<void> {
  const existing = await ctx.db
    .query('vehicleOwnershipSummaries')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .unique();
  const activeListedCount = Math.max(0, (existing?.activeListedCount ?? 0) + delta);
  if (existing) {
    await ctx.db.patch(existing._id, { activeListedCount, updatedAt: Date.now() });
  } else {
    await ctx.db.insert('vehicleOwnershipSummaries', {
      playerId,
      activeOwnedCount: 0,
      activeListedCount,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Updates the per-player active ownership summary for an existing vehicle.
 * Call in the same mutation as the corresponding vehicle patch. Unmarked
 * legacy vehicles are adopted from their next state, which makes the v1
 * backfill safe to run concurrently with normal writes.
 */
export async function recordVehicleOwnershipChange(
  ctx: MutationCtx,
  previous: Pick<Doc<'vehicles'>,
    'ownerType' | 'ownerId' | 'deletionArchiveState' | 'ownershipSummaryVersion'
    | 'garageCapacityVersion' | 'availability'
  >,
  next: VehicleOwnershipState & Partial<Pick<Doc<'vehicles'>, 'availability'>>,
): Promise<void> {
  const previousOwner = previous.ownershipSummaryVersion === 1 && activeVehicleOwner(previous)
    ? previous.ownerId as Id<'players'>
    : null;
  const nextOwner = activeVehicleOwner(next) ? next.ownerId as Id<'players'> : null;
  if (previousOwner !== nextOwner) {
    if (previousOwner) await adjustActiveOwnedVehicleCount(ctx, previousOwner, -1);
    if (nextOwner) await adjustActiveOwnedVehicleCount(ctx, nextOwner, 1);
  }

  const nextAvailability = next.availability ?? previous.availability;
  const previousListedOwner = previous.garageCapacityVersion === 1
    && activeVehicleOwner(previous)
    && Boolean(previous.availability?.activeListingGameId)
    ? previous.ownerId as Id<'players'>
    : null;
  const nextListedOwner = previous.garageCapacityVersion === 1
    && activeVehicleOwner(next)
    && Boolean(nextAvailability?.activeListingGameId)
    ? next.ownerId as Id<'players'>
    : null;
  if (previousListedOwner !== nextListedOwner) {
    if (previousListedOwner) await adjustActiveListedVehicleCount(ctx, previousListedOwner, -1);
    if (nextListedOwner) await adjustActiveListedVehicleCount(ctx, nextListedOwner, 1);
  }
}

export async function recordVehicleOwnerTypeChange(
  ctx: MutationCtx,
  previousOwnerType: Doc<'vehicles'>['ownerType'],
  nextOwnerType: Doc<'vehicles'>['ownerType'],
): Promise<void> {
  if (previousOwnerType === nextOwnerType) return;
  await adjustSystemMetrics(ctx, {
    playerOwnedVehicles: nextOwnerType === 'player' ? 1 : -1,
  });
}

export async function recordStorePurchaseMetrics(
  ctx: MutationCtx,
  values: { coinsGranted?: number; refunded?: boolean; occurredAt: number },
): Promise<void> {
  const dayKey = metricsDayKey(values.occurredAt);
  await addMetricDeltas(ctx, `day:${dayKey}`, {
    storePurchaseCount: values.coinsGranted ? 1 : 0,
    storeCoinsGranted: values.coinsGranted ?? 0,
    storeRefundCount: values.refunded ? 1 : 0,
  });
}

export async function recordNewPlayerMetrics(
  ctx: MutationCtx,
  player: Pick<Doc<'players'>, '_id' | 'role' | 'balance' | 'gallery' | 'createdAt'>,
): Promise<void> {
  await adjustSystemMetrics(ctx, {
    totalPlayers: 1,
    totalAdmins: player.role === 'player' ? 0 : 1,
    totalGalleries: player.gallery ? 1 : 0,
    moneySupply: player.balance,
  });
  await syncDirectoryMembership(ctx, player._id);
  const dayKey = metricsDayKey(player.createdAt);
  await addMetricDeltas(ctx, `day:${dayKey}`, { newPlayerCount: 1 });
}

export async function recordGalleryCreated(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
): Promise<void> {
  await adjustSystemMetrics(ctx, { totalGalleries: 1 });
  const existing = await galleryStatsRow(ctx, galleryOwnerId);
  if (!existing) await ctx.db.insert('galleryStats', zeroGalleryStats(galleryOwnerId));
}

export async function recordTransactionMetrics(
  ctx: MutationCtx,
  transaction: Pick<Doc<'transactions'>, 'price' | 'commission' | 'galleryId' | 'completedAt'>,
): Promise<void> {
  const now = transaction.completedAt;
  await adjustSystemMetrics(ctx, { transactionsTotal: 1, totalTradeVolume: transaction.price });
  const dayKey = metricsDayKey(now);
  await addMetricDeltas(ctx, `day:${dayKey}`, {
    transactionCount: 1, transactionVolume: transaction.price, galleryCommission: transaction.commission ?? 0,
  });

  if (!transaction.galleryId) return;
  const galleryOwnerId = transaction.galleryId as Id<'players'>;
  const existing = await galleryStatsRow(ctx, galleryOwnerId);
  const current = existing ?? zeroGalleryStats(galleryOwnerId);
  const galleryPatch = {
    totalSalesCount: current.totalSalesCount + 1,
    totalRevenue: current.totalRevenue + transaction.price,
    totalCommission: current.totalCommission + (transaction.commission ?? 0),
    lastSaleAt: Math.max(current.lastSaleAt ?? 0, now),
    updatedAt: Date.now(),
  };
  if (existing) await ctx.db.patch(existing._id, galleryPatch);
  else await ctx.db.insert('galleryStats', { ...current, ...galleryPatch });
}

export async function insertTransactionWithMetrics(
  ctx: MutationCtx,
  transaction: NewTransaction,
): Promise<Id<'transactions'>> {
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', transaction.vehicleGameId)).unique();
  const enrichedTransaction: NewTransaction = {
    ...transaction,
    vehicleBrand: transaction.vehicleBrand ?? vehicle?.brand,
    referenceMarketValue: transaction.referenceMarketValue ?? vehicle?.marketValue,
    // Ağırlık satışın taraflarından ve kaynağından türetilir; çağıran kodun
    // endeks etkisini keyfî olarak yükseltmesine izin verilmez.
    marketSignalWeight: brandMarketSaleWeight(transaction),
  };
  const id = await ctx.db.insert('transactions', enrichedTransaction);
  await recordBrokerageResale(ctx, enrichedTransaction, id);
  await recordBrandMarketSale(ctx, enrichedTransaction);
  if (enrichedTransaction.buyerType === 'player' && ['listing', 'offer', 'direct', 'consignment', 'auction', 'brokerage'].includes(enrichedTransaction.source)) {
    const buyerId = ctx.db.normalizeId('players', enrichedTransaction.buyerId);
    if (buyerId) await recordFirstPurchase(ctx, buyerId, id, enrichedTransaction.completedAt);
  }
  // Only new completed sales enqueue a receipt; historic transactions are not replayed.
  if (enrichedTransaction.sellerType === 'player' && ['listing', 'offer', 'direct', 'consignment'].includes(enrichedTransaction.source)) {
    const sellerId = ctx.db.normalizeId('players', enrichedTransaction.sellerId);
    if (sellerId) {
      await ctx.db.insert('saleCelebrations', {
        sellerId, transactionId: id,
        vehicleTitle: enrichedTransaction.vehicleTitle ?? (vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : 'Aracın'),
        model3d: vehicle?.model3d ?? vehicleModelSlug(vehicle?.brand, vehicle?.model),
        proceeds: Math.max(0, enrichedTransaction.sellerAccounting?.proceeds ?? enrichedTransaction.price - (enrichedTransaction.commission ?? 0)),
        completedAt: enrichedTransaction.completedAt, pending: true,
      });
    }
  }
  if (enrichedTransaction.buyerType === 'player' && ['listing', 'offer', 'direct', 'consignment', 'auction', 'brokerage'].includes(enrichedTransaction.source)) {
    const buyerId = ctx.db.normalizeId('players', enrichedTransaction.buyerId);
    if (buyerId) {
      await ctx.db.insert('purchaseCelebrations', {
        buyerId, transactionId: id,
        vehicleTitle: enrichedTransaction.vehicleTitle ?? (vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : 'Yeni aracın'),
        model3d: vehicle?.model3d ?? vehicleModelSlug(vehicle?.brand, vehicle?.model),
        price: enrichedTransaction.price,
        completedAt: enrichedTransaction.completedAt, pending: true,
      });
    }
  }
  await recordTransactionMetrics(ctx, enrichedTransaction);
  await recordWeeklyMissionTransaction(ctx, transaction);
  await recordWeeklyBrandPurchase(ctx, {
    transactionId: id,
    buyerId: enrichedTransaction.buyerId,
    buyerType: enrichedTransaction.buyerType,
    sellerType: enrichedTransaction.sellerType,
    vehicleGameId: enrichedTransaction.vehicleGameId,
    brand: enrichedTransaction.vehicleBrand,
    rarity: vehicle?.rarity,
    source: enrichedTransaction.source,
    completedAt: enrichedTransaction.completedAt,
  });
  return id;
}
