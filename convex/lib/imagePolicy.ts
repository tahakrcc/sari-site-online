export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 8_192;
export const MAX_IMAGE_PIXELS = 32_000_000;
export const ALLOWED_IMAGE_CONTENT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type SupportedImageFormat = 'jpeg' | 'png' | 'webp';

export function detectImageMagic(bytes: Uint8Array): SupportedImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'png';
  if (bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
  return null;
}

export function imageMetadataValidationError(metadata: { contentType?: string; size: number }): string | null {
  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(metadata.contentType ?? '')) return 'Yalnızca JPEG, PNG veya WebP fotoğraf yüklenebilir.';
  if (metadata.size > MAX_IMAGE_BYTES) return 'Fotoğraf boyutu en fazla 5 MB olabilir.';
  return null;
}

export function imageDimensionsValidationError(width: number, height: number): string | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return 'Fotoğraf boyutları okunamadı.';
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) return `Fotoğrafın bir kenarı en fazla ${MAX_IMAGE_DIMENSION} piksel olabilir.`;
  if (width * height > MAX_IMAGE_PIXELS) return 'Fotoğraf toplam piksel sınırını aşıyor.';
  return null;
}

