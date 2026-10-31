import { describe, expect, it } from 'vitest';
import { galleryBuildingScene, GALLERY_FLOOR_HEIGHT } from './galleryBuildingScene';

describe('gallery scene configurations', () => {
  for (const floorCount of [1, 2, 3] as const) {
    for (const annex of [false, true]) for (const garageOwned of [false, true]) {
      it(`${floorCount} floors, annex=${annex}, garage=${garageOwned}`, () => {
        const scene = galleryBuildingScene({ floorCount, garageOwned,
          ownedCustomizationIds: annex ? ['annex'] : [], equippedCustomizationIds: annex ? ['annex'] : [] });
        const sectionCount = 1 + Number(annex) + Number(annex && garageOwned);
        expect(scene.activeSections).toHaveLength(sectionCount);
        expect(scene.upperInstances).toHaveLength((floorCount - 1) * sectionCount);
        expect(scene.roofCaps).toHaveLength(sectionCount);
        for (const cap of scene.roofCaps) expect(cap.position[1]).toBeCloseTo(floorCount * GALLERY_FLOOR_HEIGHT + .1);
        for (const instance of scene.upperInstances) {
          expect(instance.position[1]).toBe((instance.floor - 1) * GALLERY_FLOOR_HEIGHT);
          expect(instance.scale.every(n => Number.isFinite(n) && n > 0)).toBe(true);
        }
        expect(scene.photoAnchor[0]).toBe(scene.bounds.center);
        if (floorCount > 1) expect(scene.sign.centerX).toBe(scene.bounds.center);
        expect(scene.vehicleAnchors.showcase).toHaveLength(3);
        expect(scene.vehicleAnchors.garage[1]).toBe(.2);
      });
    }
  }
  it('hiding a purchased annex removes all its upper parts and recenters the sign', () => {
    const scene = galleryBuildingScene({ floorCount: 3, garageOwned: true, ownedCustomizationIds: ['annex'], equippedCustomizationIds: [] });
    expect(scene.activeSections.map(s => s.id)).toEqual(['main']);
    expect(scene.wingFascia).toEqual([]);
    expect(scene.sign.centerX).toBeCloseTo(7.88);
    expect(scene.layout.garageOwned).toBe(true);
  });
});
