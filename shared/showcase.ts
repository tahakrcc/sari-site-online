// Profil ve galeri vitrini için tek sunucu-otoriteli kapasite.
export const MAX_SHOWCASE_VEHICLES = 3;

export function clampShowcaseVehicleIds(ids: string[]) {
  return [...new Set(ids)].slice(0, MAX_SHOWCASE_VEHICLES);
}
