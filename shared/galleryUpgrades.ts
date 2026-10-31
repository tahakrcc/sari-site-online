import { galleryProgression, type GalleryBusinessOwner } from './galleryProgression';
export const galleryUpgradeKinds = ['inventory', 'listings', 'consignment'] as const;
export type GalleryUpgradeKind = typeof galleryUpgradeKinds[number];
export const galleryUpgradeCatalog = {
  inventory: { title: 'Depo genişletme', slots: 4, price: 250_000, description: 'Satışta olmayan araçlar için ek yer.' },
  listings: { title: 'Satış alanı genişletme', slots: 5, price: 450_000, description: 'Galeri adına daha fazla aktif ilan.' },
  consignment: { title: 'Konsinye alanı', slots: 5, price: 300_000, description: 'Başkalarından satışa kabul edilen araçlar için ek yer.' },
} as const;
export type GalleryUpgradeState = {
  upgradeLevels?: { inventory: number; listings: number; consignment: number };
  extraInventorySlots?: number;
  extraConsignmentSlots?: number;
  ownedCustomizationIds?: string[];
  equippedCustomizationIds?: string[];
};
export type UpgradeOwner = GalleryBusinessOwner & { gallery?: (NonNullable<GalleryBusinessOwner['gallery']> & GalleryUpgradeState) | null };
export function galleryUpgradeLevel(gallery: GalleryUpgradeState | null | undefined, kind: GalleryUpgradeKind) {
  return Math.max(0, Math.min(3, Math.floor(gallery?.upgradeLevels?.[kind] ?? 0)));
}
export function galleryCapacities(owner: UpgradeOwner) {
  const base = galleryProgression(owner);
  const g = owner.gallery;
  const legacy = Math.max(0, g?.extraInventorySlots ?? 0);
  return {
    inventory: base.inventorySlots + legacy + galleryUpgradeLevel(g, 'inventory') * 4,
    listings: base.inventorySlots + legacy + galleryUpgradeLevel(g, 'listings') * 5 + (g?.ownedCustomizationIds?.includes('annex') ? 5 : 0),
    consignment: base.consignmentSlots + Math.max(0, g?.extraConsignmentSlots ?? 0) + galleryUpgradeLevel(g, 'consignment') * 5,
  };
}
export function galleryUpgradeOffer(owner: UpgradeOwner, kind: GalleryUpgradeKind) {
  const level = galleryUpgradeLevel(owner.gallery, kind);
  return { kind, ...galleryUpgradeCatalog[kind], level, maxLevel: 3,
    price: galleryUpgradeCatalog[kind].price * [1, 2, 4, 4][level],
    requiredTier: Math.min(3, level + 1),
    locked: galleryProgression(owner).tier < level + 1,
    limit: galleryCapacities(owner)[kind],
  };
}
// Structural expansions are permanent; hiding decorations never removes rights.
export function galleryRenderCustomizations(gallery: GalleryUpgradeState) {
  return [...(gallery.equippedCustomizationIds ?? []), ...galleryUpgradeKinds.flatMap(kind => {
    const level = galleryUpgradeLevel(gallery, kind);
    return level ? [`expansion-${kind}-${level}`] : [];
  })];
}
