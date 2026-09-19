import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { insertOwnershipEvent } from './vehicleOwnershipEvents';
import { recordWeeklyMissionTransaction } from './weeklyMissionMetrics';
import { normalizeSearchText } from '../../shared/search';

/** Garaj araması için normalize metin (marka/model/trim/yıl sabit olduğundan tek sefer yazılır). */
export function vehicleSearchText(
  vehicle: Pick<Doc<'vehicles'>, 'brand' | 'model' | 'trim' | 'year'>,
): string {
  return normalizeSearchText(`${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${vehicle.year}`);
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

const zeroSystemMetrics = () => ({
  key: 'global' as const,
  totalPlayers: 0,
  totalAdmins: 0,
  totalGalleries: 0,
  totalVehicles: 0,
  playerOwnedVehicles: 0,
  activeListings: 0,
  systemListings: 0,
  openReports: 0,
  moneySupply: 0,
  transactionsTotal: 0,
  totalTradeVolume: 0,
  updatedAt: Date.now(),
});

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
  const existing = await ctx.db.query('systemMetrics').withIndex('by_key', (q) => q.eq('key', 'global')).unique();
  const current = existing ?? zeroSystemMetrics();
  const next = {
    totalPlayers: Math.max(0, current.totalPlayers + (deltas.totalPlayers ?? 0)),
    totalAdmins: Math.max(0, current.totalAdmins + (deltas.totalAdmins ?? 0)),
    totalGalleries: Math.max(0, current.totalGalleries + (deltas.totalGalleries ?? 0)),
    totalVehicles: Math.max(0, current.totalVehicles + (deltas.totalVehicles ?? 0)),
    playerOwnedVehicles: Math.max(0, current.playerOwnedVehicles + (deltas.playerOwnedVehicles ?? 0)),
    activeListings: Math.max(0, current.activeListings + (deltas.activeListings ?? 0)),
    systemListings: Math.max(0, current.systemListings + (deltas.systemListings ?? 0)),
    openReports: Math.max(0, current.openReports + (deltas.openReports ?? 0)),
    moneySupply: Math.max(0, current.moneySupply + (deltas.moneySupply ?? 0)),
    transactionsTotal: Math.max(0, current.transactionsTotal + (deltas.transactionsTotal ?? 0)),
    totalTradeVolume: Math.max(0, current.totalTradeVolume + (deltas.totalTradeVolume ?? 0)),
    updatedAt: Date.now(),
  };
  if (existing) await ctx.db.patch(existing._id, next);
  else await ctx.db.insert('systemMetrics', { ...current, ...next });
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
  await ctx.db.patch(player._id, patch);
  if (patch.balance !== undefined) {
    await recordPlayerBalanceChange(ctx, player.balance, patch.balance);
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
  const daily = await ctx.db.query('dailyMetrics').withIndex('by_dayKey', (q) => q.eq('dayKey', dayKey)).unique();
  const patch = {
    storePurchaseCount: (daily?.storePurchaseCount ?? 0) + (values.coinsGranted ? 1 : 0),
    storeCoinsGranted: (daily?.storeCoinsGranted ?? 0) + (values.coinsGranted ?? 0),
    storeRefundCount: (daily?.storeRefundCount ?? 0) + (values.refunded ? 1 : 0),
    updatedAt: Date.now(),
  };
  if (daily) await ctx.db.patch(daily._id, patch);
  else await ctx.db.insert('dailyMetrics', {
    dayKey,
    transactionCount: 0,
    transactionVolume: 0,
    galleryCommission: 0,
    newPlayerCount: 0,
    ...patch,
  });
}

export async function recordNewPlayerMetrics(
  ctx: MutationCtx,
  player: Pick<Doc<'players'>, 'role' | 'balance' | 'gallery' | 'createdAt'>,
): Promise<void> {
  await adjustSystemMetrics(ctx, {
    totalPlayers: 1,
    totalAdmins: player.role === 'player' ? 0 : 1,
    totalGalleries: player.gallery ? 1 : 0,
    moneySupply: player.balance,
  });
  const dayKey = metricsDayKey(player.createdAt);
  const daily = await ctx.db.query('dailyMetrics').withIndex('by_dayKey', (q) => q.eq('dayKey', dayKey)).unique();
  if (daily) {
    await ctx.db.patch(daily._id, { newPlayerCount: daily.newPlayerCount + 1, updatedAt: Date.now() });
  } else {
    await ctx.db.insert('dailyMetrics', {
      dayKey,
      transactionCount: 0,
      transactionVolume: 0,
      galleryCommission: 0,
      storePurchaseCount: 0,
      storeCoinsGranted: 0,
      storeRefundCount: 0,
      newPlayerCount: 1,
      updatedAt: Date.now(),
    });
  }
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
  const daily = await ctx.db.query('dailyMetrics').withIndex('by_dayKey', (q) => q.eq('dayKey', dayKey)).unique();
  const dailyPatch = {
    transactionCount: (daily?.transactionCount ?? 0) + 1,
    transactionVolume: (daily?.transactionVolume ?? 0) + transaction.price,
    galleryCommission: (daily?.galleryCommission ?? 0) + (transaction.commission ?? 0),
    updatedAt: Date.now(),
  };
  if (daily) await ctx.db.patch(daily._id, dailyPatch);
  else await ctx.db.insert('dailyMetrics', {
    dayKey,
    ...dailyPatch,
    storePurchaseCount: 0,
    storeCoinsGranted: 0,
    storeRefundCount: 0,
    newPlayerCount: 0,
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
  const id = await ctx.db.insert('transactions', transaction);
  await recordTransactionMetrics(ctx, transaction);
  await recordWeeklyMissionTransaction(ctx, transaction);
  return id;
}
