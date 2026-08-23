import { describe, expect, it } from 'vitest';

import { isGlb2, MAX_OPTIMIZED_MODEL_BYTES, MAX_RAW_MODEL_BYTES, MODEL_OPTIMIZATION_PROFILE } from './vehicleModelPolicy';

function header(version: number) {
  const bytes = new Uint8Array(12);
  bytes.set([0x67, 0x6c, 0x54, 0x46]);
  new DataView(bytes.buffer).setUint32(4, version, true);
  return bytes;
}

describe('vehicle model upload policy', () => {
  it('accepts only a GLB 2.0 header', () => {
    expect(isGlb2(header(2))).toBe(true);
    expect(isGlb2(header(1))).toBe(false);
    expect(isGlb2(new Uint8Array([1, 2, 3]))).toBe(false);
  });

  it('keeps the legacy-compatible compression profile and bounded sizes', () => {
    expect(MODEL_OPTIMIZATION_PROFILE).toBe('gltf-transform:webp-1024:no-draco');
    expect(MAX_RAW_MODEL_BYTES).toBe(80 * 1024 * 1024);
    expect(MAX_OPTIMIZED_MODEL_BYTES).toBe(12 * 1024 * 1024);
  });
});
