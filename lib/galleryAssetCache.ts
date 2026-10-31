import { Directory, File, Paths } from 'expo-file-system';
import { digest, CryptoDigestAlgorithm } from 'expo-crypto';
import { bundledGalleryResource } from './galleryBundledAssets';

export type GalleryResource = { url: string; bytes: number; sha256: string };
const pending = new Map<string, Promise<string>>();
const readers = new Map<string, number>();
const directory = () => new Directory(Paths.document, 'gallery-building');
const legacyDirectory = () => new Directory(Paths.cache, 'gallery-building');
const fileKey = (file: File) => file.name.endsWith('.asset') || file.name.endsWith('.part')
  ? file.name.slice(0, file.name.lastIndexOf('.')) : null;

export function getGalleryCacheUsage() {
  let bytes = 0;
  let protectedBytes = 0;
  for (const dir of [directory(), legacyDirectory()]) {
    if (!dir.exists) continue;
    for (const file of dir.list()) {
      if (!(file instanceof File)) continue;
      const size = file.size ?? 0;
      bytes += size;
      const key = fileKey(file);
      if (key && (readers.has(key) || pending.has(key))) protectedBytes += size;
    }
  }
  return { bytes, protectedBytes, downloading: pending.size };
}

export function clearUnusedGalleryCache() {
  let removedBytes = 0;
  let failedFiles = 0;
  for (const dir of [directory(), legacyDirectory()]) {
    if (!dir.exists) continue;
    for (const file of dir.list()) {
      if (!(file instanceof File)) continue;
      const key = fileKey(file);
      if (!key || readers.has(key) || pending.has(key)) continue;
      try { const size = file.size ?? 0; file.delete(); removedBytes += size; }
      catch { failedFiles++; }
    }
  }
  return { removedBytes, failedFiles, usage: getGalleryCacheUsage() };
}
async function valid(file: File, spec: GalleryResource) {
  if (!file.exists || file.size !== spec.bytes) return false;
  const hash = await digest(CryptoDigestAlgorithm.SHA256, await file.bytes());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') === spec.sha256;
}
export async function acquireGalleryResource(spec: GalleryResource) {
  if (!/^https:\/\//.test(spec.url) || !/^[a-f0-9]{64}$/.test(spec.sha256) || !Number.isSafeInteger(spec.bytes) || spec.bytes <= 0 || spec.bytes > 8 * 1024 * 1024) throw new Error('Invalid gallery resource');
  const key = spec.sha256;
  readers.set(key, (readers.get(key) ?? 0) + 1);
  let released = false;
  const release = () => { if (released) return; released = true; const count = (readers.get(key) ?? 1) - 1; if (count) readers.set(key, count); else readers.delete(key); };
  try {
    let work = pending.get(key);
    if (!work) {
      work = (async () => {
        const dir = directory(); dir.create({ idempotent: true, intermediates: true });
        const file = new File(dir, key + '.asset');
        if (await valid(file, spec)) return file.uri;
        if (file.exists) file.delete();
        const oldFile = new File(legacyDirectory(), key + '.asset');
        if (await valid(oldFile, spec)) {
          oldFile.move(file);
          return file.uri;
        }
        const partial = new File(dir, key + '.part');
        let moved = false;
        try {
          const bundledUri = await bundledGalleryResource(key);
          if (bundledUri) {
            const bundledFile = new File(bundledUri);
            if (!await valid(bundledFile, spec)) throw new Error('Bundled gallery resource checksum mismatch');
            if (partial.exists) partial.delete();
            await bundledFile.copy(partial);
          } else {
            await File.downloadFileAsync(spec.url, partial, { idempotent: true });
          }
          if (!await valid(partial, spec)) throw new Error('Gallery resource checksum mismatch');
          partial.move(file); moved = true;
          return file.uri;
        } finally { if (!moved && partial.exists) partial.delete(); }
      })();
      pending.set(key, work);
      void work.finally(() => pending.delete(key)).catch(() => {});
    }
    return { uri: await work, release };
  } catch (error) { release(); throw error; }
}
