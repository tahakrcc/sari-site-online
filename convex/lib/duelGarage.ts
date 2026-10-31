import { makeFunctionReference } from 'convex/server';
import { dailyDuelSchedule } from '../../shared/dailyDuels';
import { DirectAggregate } from '@convex-dev/aggregate';
import { components } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

// Separate per-owner namespaces in the existing aggregate component. No global
// root is written by unrelated owners; rank access does not scan the garage.
export const duelGarage = new DirectAggregate<{ Namespace: string; Key: string; Id: string }>(components.galleryHistory);
const namespace = (owner: string) => `duel-garage:${owner}`;
const modelPrefix = (v: Pick<Doc<'vehicles'>, 'brand' | 'model'>) =>
  `${JSON.stringify([v.brand.trim().normalize('NFKC').toLocaleLowerCase('tr-TR'), v.model.trim().normalize('NFKC').toLocaleLowerCase('tr-TR')])}:`;
export function eligibleDuelVehicle(vehicle: Doc<'vehicles'> | null, owner: string): vehicle is Doc<'vehicles'> {
  return !!vehicle && vehicle.ownerType === 'player' && vehicle.ownerId === owner
    && !vehicle.deletionArchiveState && !vehicle.availability?.partsOnly;
}
function entry(v: Doc<'vehicles'> | null) {
  return v && eligibleDuelVehicle(v, v.ownerId)
    ? { namespace: namespace(v.ownerId), key: modelPrefix(v) + v.gameId, id: v._id } : null;
}
export async function syncDuelGarage(ctx: MutationCtx, before: Doc<'vehicles'> | null, after: Doc<'vehicles'> | null, enroll = true) {
  const oldEntry = entry(before), newEntry = entry(after);
  if (JSON.stringify(oldEntry) === JSON.stringify(newEntry)) return;
  if (oldEntry) await duelGarage.deleteIfExists(ctx, oldEntry);
  if (newEntry) await duelGarage.insertIfDoesNotExist(ctx, newEntry);
  // A player who had no car can join as soon as an eligible car is acquired.
  // Do not schedule enrollment during backfill or ordinary metadata updates.
  if (!enroll) return;
  if (newEntry && after && before !== null && oldEntry?.namespace === newEntry.namespace) return;
  if (newEntry && after) {
    const playerId = ctx.db.normalizeId('players', after.ownerId);
    if (!playerId) return;
    const profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
    if (!profile?.enabled) return;
    const dayKey = dailyDuelSchedule(Date.now()).dayKey;
    const existing = await ctx.db.query('dailyDuelEntries').withIndex('by_day_player', q => q.eq('dayKey', dayKey).eq('playerId', playerId)).unique();
    if (!existing) await ctx.scheduler.runAfter(0,
      makeFunctionReference<'mutation', { playerId: Id<'players'> }, null>('dailyDuels:ensureAutomaticEntry'), { playerId });
  }
}

// Once per owner, 25 documents per transaction. Concurrent ownership changes
// use the same idempotent writes; persisted progress makes retries safe.
export async function prepareDuelGarage(ctx: MutationCtx, playerId: Id<'players'>) {
  let state = await ctx.db.query('dailyDuelGarageState').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
  if (state?.ready) return true;
  if (!state) {
    const id = await ctx.db.insert('dailyDuelGarageState', { playerId, ready: false });
    state = (await ctx.db.get(id))!;
  }
  const page = await ctx.db.query('vehicles').withIndex('by_owner', q => q.eq('ownerId', playerId))
    .paginate({ cursor: state.cursor ?? null, numItems: 25, maximumRowsRead: 25, maximumBytesRead: 256 * 1024 });
  for (const vehicle of page.page) await syncDuelGarage(ctx, null, vehicle, false);
  await ctx.db.patch(state._id, { ready: page.isDone, cursor: page.isDone ? undefined : page.continueCursor });
  return page.isDone;
}

export async function randomDuelVehicle(ctx: MutationCtx, playerId: Id<'players'>, previousGameId?: string) {
  const opts = { namespace: namespace(playerId) };
  const total = await duelGarage.count(ctx, opts);
  if (!total) return null;
  const previous = previousGameId ? await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', previousGameId)).unique() : null;
  let skipStart = 0, skipCount = 0;
  if (previous) {
    const prefix = modelPrefix(previous);
    const sameModel = await duelGarage.count(ctx, { ...opts, bounds: { lower: { key: prefix, inclusive: true }, upper: { key: prefix + '\uffff', inclusive: true } } });
    if (sameModel && sameModel < total) {
      skipStart = await duelGarage.indexOf(ctx, prefix, opts);
      skipCount = sameModel;
    } else if (total > 1 && eligibleDuelVehicle(previous, playerId)) {
      skipStart = await duelGarage.indexOf(ctx, prefix + previous.gameId, opts);
      skipCount = 1;
    }
  }
  let offset = Math.floor(Math.random() * (total - skipCount));
  if (offset >= skipStart) offset += skipCount;
  const selected = await duelGarage.at(ctx, offset, opts);
  const vehicle = await ctx.db.get(selected.id as Id<'vehicles'>);
  // Current ownership is always authoritative, even during migration.
  return eligibleDuelVehicle(vehicle, playerId) ? vehicle : null;
}
