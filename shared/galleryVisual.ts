import { galleryAssetPackage } from './galleryAssetPackage';
import type { GalleryBuildingState } from './galleryBuilding';

// Visual rollout is independent of paid building upgrades.
export function galleryVisualPackage() {
  return galleryAssetPackage(process.env.EXPO_PUBLIC_GALLERY_ASSET_BASE_URL ||
    'https://models.sariaraba.com.tr/gallery-building/v2-769e2d63e918ffe7/')!;
}
export function galleryVisualState(state?: GalleryBuildingState, customizationIds: readonly string[] = []): GalleryBuildingState {
  return state ?? { floorCount: 1, ownedCustomizationIds: customizationIds, equippedCustomizationIds: customizationIds };
}
