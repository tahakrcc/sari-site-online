import { beforeEach, expect, it, vi } from 'vitest';

const asset = vi.hoisted(() => ({ fromURI: vi.fn() }));
vi.mock('expo-asset', () => ({ Asset: asset }));

import { readableBundledAssetUri } from './readableBundledAsset';

beforeEach(() => asset.fromURI.mockReset());

it('copies Android drawable resources to a file that the 3D bridge can read', async () => {
  const downloadAsync = vi.fn().mockResolvedValue(undefined);
  asset.fromURI.mockReturnValue({ localUri: 'file:///cache/ExponentAsset-image', downloadAsync });
  const bundled = { uri: 'assets_gallerybuilding_resources_image', localUri: 'assets_gallerybuilding_resources_image', downloadAsync: vi.fn() };

  await expect(readableBundledAssetUri(bundled as any)).resolves.toBe('file:///cache/ExponentAsset-image');
  expect(asset.fromURI).toHaveBeenCalledWith(bundled.uri);
  expect(downloadAsync).toHaveBeenCalledOnce();
  expect(bundled.downloadAsync).not.toHaveBeenCalled();
});

it('uses a readable bundled model file without copying it', async () => {
  await expect(readableBundledAssetUri({ localUri: 'file:///cache/ground.gltf' } as any)).resolves.toBe('file:///cache/ground.gltf');
  expect(asset.fromURI).not.toHaveBeenCalled();
});
