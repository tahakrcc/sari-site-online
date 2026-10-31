import { MAX_SHOWCASE_VEHICLES, clampShowcaseVehicleIds } from './showcase';

// Building floors are independent of business tier and inventory expansions.
export type GalleryFloorCount = 1 | 2 | 3;
export type GalleryBuildingState = {
  floorCount?: GalleryFloorCount;
  garageOwned?: boolean;
  garageVehicleId?: string;
  ownedCustomizationIds?: readonly string[];
  equippedCustomizationIds?: readonly string[];
};

export function galleryBuildingLayout(gallery: GalleryBuildingState | null | undefined) {
  const floors = gallery?.floorCount ?? 1;
  const annexOwned = gallery?.ownedCustomizationIds?.includes('annex') ?? false;
  const annexVisible = annexOwned && (gallery?.equippedCustomizationIds?.includes('annex') ?? false);
  const garageOwned = annexOwned && gallery?.garageOwned === true;
  return {
    floors,
    annexOwned,
    annexFloors: annexVisible ? floors : 0,
    garageOwned,
    garageVisible: garageOwned && annexVisible,
    garageFloors: garageOwned && annexVisible ? floors : 0,
    roofFloor: floors,
    showcaseSlots: MAX_SHOWCASE_VEHICLES,
    garageSlots: garageOwned ? 1 : 0,
  };
}

export type GalleryPhotoLocation = 'studio' | 'gallery-front' | 'garage';

export function galleryPhotoLocations(gallery: GalleryBuildingState | null | undefined): GalleryPhotoLocation[] {
  if (!gallery) return ['studio'];
  return galleryBuildingLayout(gallery).garageOwned ? ['gallery-front', 'garage'] : ['gallery-front'];
}

export type GalleryVehiclePlacement = {
  showcaseVehicleIds: string[];
  garageVehicleId?: string;
};

export type GalleryPlaceableVehicle = {
  gameId: string;
  ownerType: string;
  ownerId: string;
  deletionArchiveState?: unknown;
};

export type GalleryPlacementResult =
  | { ok: true; placement: GalleryVehiclePlacement }
  | { ok: false; reason: 'vehicle-unavailable' | 'garage-locked' | 'showcase-full' };

// The caller must supply the authenticated player and the current database vehicle.
// Moving into an occupied garage replaces its display selection, never the vehicle.
export function placeGalleryVehicle(args: {
  playerId: string;
  vehicle: GalleryPlaceableVehicle;
  gallery: GalleryBuildingState | null | undefined;
  placement: GalleryVehiclePlacement;
  destination: 'showcase' | 'garage' | 'none';
}): GalleryPlacementResult {
  const { vehicle, playerId, gallery, destination } = args;
  if (vehicle.ownerType !== 'player' || vehicle.ownerId !== playerId || vehicle.deletionArchiveState) {
    return { ok: false, reason: 'vehicle-unavailable' };
  }
  if (destination === 'garage' && !galleryBuildingLayout(gallery).garageOwned) {
    return { ok: false, reason: 'garage-locked' };
  }
  const originalShowcase = clampShowcaseVehicleIds(args.placement.showcaseVehicleIds);
  const showcaseVehicleIds = originalShowcase
    .filter(id => id !== vehicle.gameId);
  if (destination === 'showcase' && showcaseVehicleIds.length >= MAX_SHOWCASE_VEHICLES) {
    return { ok: false, reason: 'showcase-full' };
  }
  return {
    ok: true,
    placement: {
      showcaseVehicleIds: destination === 'showcase'
        ? originalShowcase.includes(vehicle.gameId) ? originalShowcase : [...showcaseVehicleIds, vehicle.gameId]
        : showcaseVehicleIds,
      garageVehicleId: destination === 'garage'
        ? vehicle.gameId
        : args.placement.garageVehicleId === vehicle.gameId ? undefined : args.placement.garageVehicleId,
    },
  };
}

// Use during ownership transfer/deletion; removing a display selection never deletes an asset.
export function removeGalleryVehicle(placement: GalleryVehiclePlacement, vehicleId: string): GalleryVehiclePlacement {
  return {
    showcaseVehicleIds: placement.showcaseVehicleIds.filter(id => id !== vehicleId),
    garageVehicleId: placement.garageVehicleId === vehicleId ? undefined : placement.garageVehicleId,
  };
}
