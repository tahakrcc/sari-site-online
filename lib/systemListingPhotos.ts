export const SYSTEM_LISTING_CAMERA_POSES = [
  [-5.7, 2.9, 6.8],
  [5.7, 2.8, 6.8],
  [-5.6, 2.8, -6.7],
  [5.6, 3, -6.7],
] as const;

export function stableVehicleHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function systemListingPhotoCount(vehicleGameId: string) {
  void vehicleGameId;
  return SYSTEM_LISTING_CAMERA_POSES.length;
}

export function systemListingCameraPoses(vehicleGameId: string) {
  const count = systemListingPhotoCount(vehicleGameId);
  const start = stableVehicleHash(`${vehicleGameId}:camera`) % SYSTEM_LISTING_CAMERA_POSES.length;
  return Array.from({ length: count }, (_, index) => SYSTEM_LISTING_CAMERA_POSES[(start + index) % SYSTEM_LISTING_CAMERA_POSES.length]);
}

export function cameraOrbitForPosition([x, y, z]: readonly [number, number, number]) {
  const theta = Math.atan2(x, z) * 180 / Math.PI;
  const phi = Math.atan2(Math.hypot(x, z), y) * 180 / Math.PI;
  return `${theta.toFixed(1)}deg ${phi.toFixed(1)}deg auto`;
}
