import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { albumModelForVehicle, ROAD_VOLUME_MODEL_KEY_SET, VEHICLE_ALBUM_EXPANSION_VOLUME, VEHICLE_ALBUM_SECOND_VOLUME, VEHICLE_ALBUM_VOLUME } from '../../shared/vehicleAlbum';

// Called inside the same ownership-transfer transaction. Repeated acquisitions
// of a model keep the original pending/completed album entry intact.
export async function grantAlbumPending(
  ctx: MutationCtx,
  vehicle: Pick<Doc<'vehicles'>, 'gameId' | 'brand' | 'model' | 'model3d'>,
  ownerId: string,
  acquiredAt: number,
) {
  const playerId = ctx.db.normalizeId('players', ownerId);
  if (!playerId) return;
  const model = albumModelForVehicle(vehicle);
  const catalog = !model && vehicle.model3d
    ? await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', vehicle.model3d!)).first()
    : null;
  if (!model && (!catalog || ROAD_VOLUME_MODEL_KEY_SET.has(catalog.model3d))) return;
  const volumeId = model ? VEHICLE_ALBUM_VOLUME
    : catalog?.albumVolume === VEHICLE_ALBUM_SECOND_VOLUME ? VEHICLE_ALBUM_SECOND_VOLUME : VEHICLE_ALBUM_EXPANSION_VOLUME;
  const modelKey = model?.key ?? catalog!.model3d;
  const existing = await ctx.db.query('vehicleAlbumEntries')
    .withIndex('by_playerId_and_volumeId_and_modelKey', (q) =>
      q.eq('playerId', playerId).eq('volumeId', volumeId).eq('modelKey', modelKey))
    .unique();
  if (existing) return;
  await ctx.db.insert('vehicleAlbumEntries', {
    playerId,
    volumeId,
    modelKey,
    vehicleGameId: vehicle.gameId,
    acquiredAt,
    state: 'pending',
  });
}
