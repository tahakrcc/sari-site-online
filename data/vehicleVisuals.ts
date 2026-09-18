// Araç silüet tipleri. Prosedürel görsel-konfig sistemi (getVehicleVisualConfig +
// silhouettePresets vb.) kaldırıldı; artık gerçek GLB 3D modeller kullanılıyor.
// Katalogda hâlâ kullanılan tek şey silüet tipidir.
export type VehicleSilhouette = 'sedan' | 'fastback' | 'hatchback' | 'suv' | 'van' | 'motorcycle' | 'boat' | 'atv' | 'utv' | 'caravan' | 'classic';
