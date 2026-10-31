import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { grantAlbumPending } from './vehicleAlbum';

export const LEGACY_OWNERSHIP_WINDOW = 24;

export type OwnershipSource = Doc<'vehicleOwnershipEvents'>['source'];
export type OwnershipRecord = Doc<'vehicles'>['ownershipHistory'][number];

function playerIdFor(ctx: MutationCtx, ownerType: OwnershipRecord['ownerType'], ownerId: string) {
  return ownerType === 'player' ? ctx.db.normalizeId('players', ownerId) ?? undefined : undefined;
}

export function boundedLegacyHistory(records: OwnershipRecord[]): OwnershipRecord[] {
  return records.slice(-LEGACY_OWNERSHIP_WINDOW);
}

export function legacyHistoryAfterTransition(
  vehicle: Pick<Doc<'vehicles'>, 'ownershipHistory'>,
  next: Omit<OwnershipRecord, 'id'> & { id?: string },
): OwnershipRecord[] {
  const closed = vehicle.ownershipHistory.map((record, index) =>
    index === vehicle.ownershipHistory.length - 1 && record.releasedAt === undefined
      ? { ...record, releasedAt: next.acquiredAt }
      : record,
  );
  return boundedLegacyHistory([...closed, { ...next, id: next.id ?? `own-${crypto.randomUUID()}` }]);
}

export async function insertOwnershipEvent(
  ctx: MutationCtx,
  args: {
    eventKey: string;
    vehicleGameId: string;
    record: OwnershipRecord;
    source: OwnershipSource;
  },
): Promise<Id<'vehicleOwnershipEvents'>> {
  const existing = await ctx.db
    .query('vehicleOwnershipEvents')
    .withIndex('by_eventKey', (q) => q.eq('eventKey', args.eventKey))
    .unique();
  if (existing) return existing._id;
  return await ctx.db.insert('vehicleOwnershipEvents', {
    eventKey: args.eventKey,
    vehicleGameId: args.vehicleGameId,
    ownerType: args.record.ownerType,
    ownerId: args.record.ownerId,
    playerId: playerIdFor(ctx, args.record.ownerType, args.record.ownerId),
    ownerName: args.record.ownerName,
    acquiredAt: args.record.acquiredAt,
    acquiredPrice: args.record.acquiredPrice,
    releasedAt: args.record.releasedAt,
    source: args.source,
    createdAt: Date.now(),
  });
}

/** Close the canonical current period and append its successor atomically. */
export async function recordOwnershipTransition(
  ctx: MutationCtx,
  args: {
    vehicle: Doc<'vehicles'>;
    eventKey: string;
    ownerType: OwnershipRecord['ownerType'];
    ownerId: string;
    ownerName: string;
    acquiredAt: number;
    acquiredPrice: number;
    source: OwnershipSource;
  },
): Promise<OwnershipRecord[]> {
  const duplicate = await ctx.db
    .query('vehicleOwnershipEvents')
    .withIndex('by_eventKey', (q) => q.eq('eventKey', args.eventKey))
    .unique();
  if (duplicate) return boundedLegacyHistory(args.vehicle.ownershipHistory);
  const current = await ctx.db
    .query('vehicleOwnershipEvents')
    .withIndex('by_vehicleGameId_and_releasedAt', (q) =>
      q.eq('vehicleGameId', args.vehicle.gameId).eq('releasedAt', undefined),
    )
    .take(2);
  for (const period of current) {
    await ctx.db.patch(period._id, { releasedAt: args.acquiredAt });
  }
  await insertOwnershipEvent(ctx, {
    eventKey: args.eventKey,
    vehicleGameId: args.vehicle.gameId,
    record: {
      id: args.eventKey,
      ownerType: args.ownerType,
      ownerId: args.ownerId,
      ownerName: args.ownerName,
      acquiredAt: args.acquiredAt,
      acquiredPrice: args.acquiredPrice,
    },
    source: args.source,
  });
  if (args.ownerType === 'player' && (args.source === 'sale' || args.source === 'trade')) {
    await grantAlbumPending(ctx, args.vehicle, args.ownerId, args.acquiredAt);
  }
  return legacyHistoryAfterTransition(args.vehicle, {
    id: args.eventKey,
    ownerType: args.ownerType,
    ownerId: args.ownerId,
    ownerName: args.ownerName,
    acquiredAt: args.acquiredAt,
    acquiredPrice: args.acquiredPrice,
  });
}
