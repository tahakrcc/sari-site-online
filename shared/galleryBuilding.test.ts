import { describe, expect, it } from 'vitest';
import { galleryBuildingLayout, galleryPhotoLocations, placeGalleryVehicle, removeGalleryVehicle } from './galleryBuilding';
import { galleryCapacities } from './galleryUpgrades';

const gallery = { ownedCustomizationIds: ['annex'], equippedCustomizationIds: ['annex'], garageOwned: true };
const vehicle = { gameId: 'car-a', ownerType: 'player', ownerId: 'player-a' };
const base = { playerId: 'player-a', vehicle, gallery, placement: { showcaseVehicleIds: ['car-a', 'car-b'] } };

describe('gallery building integration rules', () => {
  it.each([1, 2, 3] as const)('keeps purchased wings aligned at %i floors without adding vehicle capacity', floorCount => {
    expect(galleryBuildingLayout({ ...gallery, floorCount })).toMatchObject({
      floors: floorCount, annexFloors: floorCount, garageFloors: floorCount,
      roofFloor: floorCount, showcaseSlots: 3, garageSlots: 1,
    });
    const owner = { level: 1, successfulSaleCount: 0, reputationRating: 0, gallery: { ...gallery, floorCount } };
    expect(galleryCapacities(owner)).toEqual(galleryCapacities({ ...owner, gallery }));
  });

  it('requires annex ownership even if stale data says the garage is owned', () => {
    expect(galleryBuildingLayout({ garageOwned: true, equippedCustomizationIds: ['annex'] }))
      .toMatchObject({ garageOwned: false, garageSlots: 0, annexFloors: 0 });
    expect(placeGalleryVehicle({ ...base, gallery: { garageOwned: true }, destination: 'garage' }))
      .toEqual({ ok: false, reason: 'garage-locked' });
  });

  it('hiding the annex preserves purchased rights and the stored selection', () => {
    const hidden = { ...gallery, equippedCustomizationIds: [], garageVehicleId: 'car-a' };
    expect(galleryBuildingLayout(hidden)).toMatchObject({ garageOwned: true, garageVisible: false, garageSlots: 1, annexFloors: 0 });
    expect(hidden.garageVehicleId).toBe('car-a');
    expect(galleryPhotoLocations(hidden)).toEqual(['gallery-front', 'garage']);
  });

  it('offers photo locations only for owned facilities', () => {
    expect(galleryPhotoLocations(null)).toEqual(['studio']);
    expect(galleryPhotoLocations({})).toEqual(['gallery-front']);
    expect(galleryPhotoLocations(gallery)).toEqual(['gallery-front', 'garage']);
  });

  it.each([
    { ...vehicle, ownerId: 'someone-else' },
    { ...vehicle, ownerType: 'npc' },
    { ...vehicle, deletionArchiveState: 'archived' },
  ])('rejects an unavailable vehicle %j', unavailable => {
    expect(placeGalleryVehicle({ ...base, vehicle: unavailable, destination: 'garage' }))
      .toEqual({ ok: false, reason: 'vehicle-unavailable' });
  });

  it('moves a showcase car into the garage without mutating the saved input', () => {
    expect(placeGalleryVehicle({ ...base, destination: 'garage' })).toEqual({
      ok: true, placement: { showcaseVehicleIds: ['car-b'], garageVehicleId: 'car-a' },
    });
    expect(base.placement.showcaseVehicleIds).toEqual(['car-a', 'car-b']);
  });

  it('replaces only the garage selection and can move it back to the showcase', () => {
    const placement = { showcaseVehicleIds: ['car-b'], garageVehicleId: 'car-c' };
    expect(placeGalleryVehicle({ ...base, placement, destination: 'garage' })).toEqual({
      ok: true, placement: { showcaseVehicleIds: ['car-b'], garageVehicleId: 'car-a' },
    });
    expect(placeGalleryVehicle({ ...base, placement: { ...placement, garageVehicleId: 'car-a' }, destination: 'showcase' }))
      .toEqual({ ok: true, placement: { showcaseVehicleIds: ['car-b', 'car-a'], garageVehicleId: undefined } });
  });

  it('preserves a garage selection when the showcase has no space', () => {
    const placement = { showcaseVehicleIds: ['car-b', 'car-c', 'car-d'], garageVehicleId: 'car-a' };
    expect(placeGalleryVehicle({ ...base, placement, destination: 'showcase' })).toEqual({ ok: false, reason: 'showcase-full' });
    expect(placement.garageVehicleId).toBe('car-a');
  });

  it('repeated selection preserves showcase order and repairs a duplicate garage placement', () => {
    expect(placeGalleryVehicle({ ...base, placement: { ...base.placement, garageVehicleId: 'car-a' }, destination: 'showcase' }))
      .toEqual({ ok: true, placement: { showcaseVehicleIds: ['car-a', 'car-b'], garageVehicleId: undefined } });
  });

  it('clears transferred vehicle placements without changing unrelated cars', () => {
    const placement = { showcaseVehicleIds: ['car-a', 'car-b'], garageVehicleId: 'car-a' };
    expect(removeGalleryVehicle(placement, 'car-a')).toEqual({ showcaseVehicleIds: ['car-b'], garageVehicleId: undefined });
    expect(removeGalleryVehicle(placement, 'car-z')).toEqual(placement);
  });
});
