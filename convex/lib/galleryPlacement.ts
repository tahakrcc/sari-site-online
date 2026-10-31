import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { placeGalleryVehicle, removeGalleryVehicle } from '../../shared/galleryBuilding';

export async function setGalleryPlacement(ctx: MutationCtx, player: Doc<'players'>, vehicle: Doc<'vehicles'>,
  destination: 'showcase' | 'garage' | 'none') {
  const result = placeGalleryVehicle({ playerId: player._id, vehicle, gallery: player.gallery,
    placement: { showcaseVehicleIds: player.showcaseVehicleIds, garageVehicleId: player.gallery?.garageVehicleId }, destination });
  if (!result.ok) {
    const errors = { 'vehicle-unavailable': 'Yalnızca sahip olduğunuz aracı yerleştirebilirsiniz.',
      'garage-locked': 'Önce yan bina ve garajı satın almalısınız.', 'showcase-full': 'Vitrinde en fazla 3 araç olabilir.' };
    throw new Error(errors[result.reason]);
  }
  await ctx.db.patch(player._id, {
    showcaseVehicleIds: result.placement.showcaseVehicleIds,
    ...(player.gallery ? { gallery: { ...player.gallery, garageVehicleId: result.placement.garageVehicleId } } : {}),
  });
}

// Runs in the same transaction as every ownership/archive/delete change.
export async function syncGalleryPlacement(ctx: MutationCtx, before: Doc<'vehicles'> | null, after: Doc<'vehicles'> | null) {
  if (!before || before.ownerType !== 'player') return;
  if (after && after.ownerType === 'player' && after.ownerId === before.ownerId
    && after.gameId === before.gameId && !after.deletionArchiveState) return;
  const ownerId = ctx.db.normalizeId('players', before.ownerId);
  if (!ownerId) return;
  const player = await ctx.db.get(ownerId);
  if (!player || (!player.showcaseVehicleIds.includes(before.gameId) && player.gallery?.garageVehicleId !== before.gameId)) return;
  const next = removeGalleryVehicle({ showcaseVehicleIds: player.showcaseVehicleIds, garageVehicleId: player.gallery?.garageVehicleId }, before.gameId);
  await ctx.db.patch(player._id, { showcaseVehicleIds: next.showcaseVehicleIds,
    ...(player.gallery ? { gallery: { ...player.gallery, garageVehicleId: next.garageVehicleId } } : {}) });
}
