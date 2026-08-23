export const MAX_RAW_MODEL_BYTES = 80 * 1024 * 1024;
export const MAX_OPTIMIZED_MODEL_BYTES = 12 * 1024 * 1024;
export const MODEL_OPTIMIZATION_PROFILE = 'gltf-transform:webp-1024:no-draco';
export const MAX_GLTF_NODES = 5_000;
export const MAX_GLTF_MESHES = 1_000;
export const MAX_GLTF_PRIMITIVES = 5_000;
export const MAX_GLTF_ACCESSORS = 10_000;
export const MAX_GLTF_TEXTURES = 128;
export const MAX_GLTF_MATERIALS = 256;
export const MAX_GLTF_TEXTURE_DIMENSION = 8_192;
export const MAX_GLTF_TEXTURE_PIXELS = 32_000_000;
export const MODEL_PROCESSING_BUDGET_MS = 45_000;

export function isGlb2(bytes: Uint8Array): boolean {
  return bytes.length >= 12
    && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46
    && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) === 2;
}

export function validateGlbContainer(bytes: Uint8Array): { chunkCount: number } {
  if (!isGlb2(bytes)) throw new Error('Dosya geçerli bir GLB 2.0 modeli değil.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== bytes.byteLength) throw new Error('GLB bildirilen uzunluğu dosya boyutuyla uyuşmuyor.');
  let offset = 12;
  let chunkCount = 0;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) throw new Error('GLB chunk başlığı eksik.');
    const chunkLength = view.getUint32(offset, true);
    if (chunkLength % 4 !== 0 || offset + 8 + chunkLength > bytes.byteLength) throw new Error('GLB chunk uzunluğu geçersiz.');
    offset += 8 + chunkLength;
    chunkCount += 1;
    if (chunkCount > 128) throw new Error('GLB çok fazla chunk içeriyor.');
  }
  if (offset !== bytes.byteLength || chunkCount < 1) throw new Error('GLB chunk yapısı geçersiz.');
  return { chunkCount };
}

export function validateGltfComplexity(counts: {
  nodes: number; meshes: number; primitives: number; accessors: number; textures: number; materials: number;
}): void {
  if (!Object.values(counts).every((value) => Number.isInteger(value) && value >= 0)) throw new Error('3D model sayaçları geçersiz.');
  if (counts.nodes > MAX_GLTF_NODES || counts.meshes > MAX_GLTF_MESHES || counts.primitives > MAX_GLTF_PRIMITIVES
    || counts.accessors > MAX_GLTF_ACCESSORS || counts.textures > MAX_GLTF_TEXTURES || counts.materials > MAX_GLTF_MATERIALS) {
    throw new Error('3D model sahne karmaşıklığı sınırlarını aşıyor.');
  }
}

export function validateGltfTextureDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0
    || width > MAX_GLTF_TEXTURE_DIMENSION || height > MAX_GLTF_TEXTURE_DIMENSION || width * height > MAX_GLTF_TEXTURE_PIXELS) {
    throw new Error('3D model dokularından biri boyut/piksel sınırını aşıyor.');
  }
}
