import { describe, expect, it } from 'vitest';
import { galleryVisualPackage, galleryVisualState } from './galleryVisual';
import { galleryBuildingLayout } from './galleryBuilding';
describe('shared gallery visual routing', () => {
  it('provides the verified model package to screens without upgrade flags', () => {
    const pkg = galleryVisualPackage();
    expect(Object.keys(pkg.assets)).toEqual(['ground', 'upper', 'roof']);
    expect(pkg.resources.length).toBeGreaterThan(3);
    expect(pkg.resources.every(r => r.url.startsWith('https://') && r.sha256.length === 64)).toBe(true);
  });
  it('legacy photo/preview calls get one floor and equipped annex, never a free garage', () => {
    const layout = galleryBuildingLayout(galleryVisualState(undefined, ['annex']));
    expect(layout).toMatchObject({ floors: 1, annexFloors: 1, garageOwned: false, garageSlots: 0 });
  });
  it('preserves actual floors and does not invent ownership from preview arguments', () => {
    const state = { floorCount: 3 as const, ownedCustomizationIds: [], equippedCustomizationIds: [] };
    expect(galleryVisualState(state, ['annex'])).toBe(state);
    expect(galleryBuildingLayout(galleryVisualState(state, ['annex']))).toMatchObject({ floors: 3, annexFloors: 0 });
  });
});
