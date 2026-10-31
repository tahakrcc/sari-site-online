// Preview in development; production remains gated until its Convex functions are deployed.
export const modularGalleryEnabled = process.env.EXPO_PUBLIC_MODULAR_GALLERY_ENABLED === 'true' ||
  (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_MODULAR_GALLERY_ENABLED !== 'false');
