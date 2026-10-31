import type { GalleryBuildingState } from './galleryBuilding';

// Initial game-money prices; building upgrades never grant capacity.
export const galleryBuildingProducts = {
  'floor-2': { title: 'İkinci kat', price: 750_000 },
  'floor-3': { title: 'Üçüncü kat', price: 1_500_000 },
  garage: { title: 'Özel garaj', price: 250_000 },
} as const;
export type GalleryBuildingProduct = keyof typeof galleryBuildingProducts;
export const galleryBuildingProductIds = ['floor-2', 'floor-3', 'garage'] as const;

export function galleryBuildingOffer(gallery: GalleryBuildingState, kind: GalleryBuildingProduct) {
  const floors = gallery.floorCount ?? 1;
  const owned = kind === 'garage' ? gallery.garageOwned === true : floors >= (kind === 'floor-2' ? 2 : 3);
  const requirement: 'annex' | 'floor-2' | null = owned ? null : kind === 'garage'
    ? gallery.ownedCustomizationIds?.includes('annex') ? null : 'annex'
    : kind === 'floor-3' && floors < 2 ? 'floor-2' : null;
  return { kind, ...galleryBuildingProducts[kind], owned, requirement };
}
