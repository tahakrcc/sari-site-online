import { galleryBuildingLayout, type GalleryBuildingState } from './galleryBuilding';

export const GALLERY_FLOOR_HEIGHT = 6.85;
export const GALLERY_BUILDING_ASSET_VERSION = 1;
const sections = {
  main: { x0: .63, x1: 15.13, z0: -7.94, z1: 6.56 },
  annex: { x0: -8.54, x1: .63, z0: -7.94, z1: 6.56 },
  garage: { x0: -16, x1: -8.54, z0: -7.06, z1: 5.88 },
} as const;

// Scene instructions shared by native and web; contains no player-car sample assets.
export function galleryBuildingScene(gallery: GalleryBuildingState) {
  const layout = galleryBuildingLayout(gallery);
  const activeSections = [
    { id: 'main', ...sections.main },
    ...(layout.annexFloors ? [{ id: 'annex', ...sections.annex }] : []),
    ...(layout.garageVisible ? [{ id: 'garage', ...sections.garage }] : []),
  ];
  const left = Math.min(...activeSections.map(s => s.x0));
  const center = (left + sections.main.x1) / 2;
  const width = sections.main.x1 - left;
  const upperInstances = activeSections.flatMap(section => Array.from({ length: layout.floors - 1 }, (_, index) => {
    const sx = (section.x1 - section.x0) / 14.5;
    const sz = (section.z1 - section.z0) / 14.5;
    return { section: section.id, floor: index + 2,
      position: [section.x0 - .63 * sx, (index + 1) * GALLERY_FLOOR_HEIGHT, section.z0 + 7.94 * sz],
      scale: [sx, 1, sz], showRedAccent: section.id === 'main' };
  }));
  return {
    assetVersion: GALLERY_BUILDING_ASSET_VERSION,
    layout, activeSections, upperInstances,
    groundGroups: { '01_Ana_Bina': true, '02_Yan_Bina_Adayi': !!layout.annexFloors,
      '03_Depo_Adayi': layout.garageVisible, '05_Tabela': true },
    // Render one cap per active section, never one per floor.
    roofCaps: activeSections.map(s => ({ section: s.id,
      position: [(s.x0 + s.x1) / 2, layout.floors * GALLERY_FLOOR_HEIGHT + .1, (s.z0 + s.z1) / 2],
      size: [s.x1 - s.x0, .18, s.z1 - s.z0] })),
    roofDetailsOffset: [0, (layout.floors - 1) * GALLERY_FLOOR_HEIGHT + .2, 0],
    // These closures are part of the accepted preview, not present in source GLBs.
    mainSideClosure: { position: [.63, 3.515, -.69], size: [.14, 6.67, 14.5], materialNode: 'Ana_Bina__wall_front' },
    wingFascia: activeSections.filter(s => s.id !== 'main').map(s => ({ ...s, y: 5.915, height: 1.87, thickness: .12 })),
    sign: { centerX: layout.floors > 1 ? center : 7.8,
      y: 5.8 + (layout.floors - 1) * GALLERY_FLOOR_HEIGHT, z: 6.94,
      scaleX: layout.floors > 1 ? Math.max(1, width * .88 / 13.6) : 1,
      scaleY: layout.floors > 1 ? 1.45 : 1 },
    vehicleAnchors: { showcase: [2.5, 7.5, 12.5].map(x => [x, .2, 11]), garage: [-12.3, .2, 1.5] },
    photoAnchor: [center, .2, 11],
    bounds: { left, right: sections.main.x1, center, width, height: layout.floors * GALLERY_FLOOR_HEIGHT },
  };
}
