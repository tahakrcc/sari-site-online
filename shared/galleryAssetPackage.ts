import manifest from './galleryBuildingAssetsV2.json';
export function galleryAssetPackage(base: string | undefined) {
  if (!base) return null;
  const root = new URL(base.endsWith('/') ? base : base + '/');
  if (root.protocol !== 'https:' || root.username || root.password || root.search || root.hash) throw new Error('Invalid gallery asset base');
  const resources = [
    ...manifest.assets.map(asset => ({ file: asset.file, bytes: asset.bytes, sha256: asset.sha256 })),
    ...Object.entries(manifest.resources).map(([file, value]) => ({ file, bytes: value.bytes, sha256: value.sha256 })),
  ].map(resource => ({ ...resource, url: new URL(resource.file, root).href }));
  return { resources, assets: Object.fromEntries(manifest.assets.map(asset => [asset.id, new URL(asset.file, root).href])) as Record<'ground' | 'upper' | 'roof', string> };
}
