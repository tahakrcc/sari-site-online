import { modelMeasurementNow, startModelTiming, recordSharedModelRequest, recordModelPreparationError } from './modelLoadMetrics';
import { Platform } from 'react-native';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { modelDownloadSources } from '../shared/modelDelivery';

const CACHE_DIR = 'vehicle-models';
const pending = new Map<string, Promise<string>>();
const readers = new Map<string, number>();
const safeCachePart = (value: string) => value.replace(/[^a-z0-9-]/gi, '-').replace(/-+/g, '-');
const modelKey = (slug: string, updatedAt: number) => {
  const safeSlug = safeCachePart(slug);
  const version = Number.isFinite(updatedAt) ? Math.max(0, Math.floor(updatedAt)) : 0;
  return `${safeSlug}-${version}`;
};
const cacheDirectory = () => new Directory(Paths.document, CACHE_DIR);
const legacyDirectory = () => new Directory(Paths.cache, CACHE_DIR);

export type ModelCacheUsage = {
  bytes: number;
  protectedBytes: number;
  downloading: number;
};

const fileKey = (file: File): string | null => {
  if (file.name.endsWith('.glb')) return file.name.slice(0, -4);
  if (file.name.endsWith('.part')) return file.name.slice(0, -5);
  return null;
};

// Inspect metadata only, never load model contents into JavaScript memory.
export function getModelCacheUsage(): ModelCacheUsage {
  const result: ModelCacheUsage = { bytes: 0, protectedBytes: 0, downloading: pending.size };
  if (Platform.OS === 'web') return result;
  for (const dir of [cacheDirectory(), legacyDirectory()]) {
    if (!dir.exists) continue;
    for (const file of dir.list()) {
      if (!(file instanceof File)) continue;
      const bytes = file.size ?? 0;
      result.bytes += bytes;
      const key = fileKey(file);
      if (key !== null && (readers.has(key) || pending.has(key))) result.protectedBytes += bytes;
    }
  }
  return result;
}

export function clearUnusedModelCache(): { removedBytes: number; failedFiles: number; usage: ModelCacheUsage } {
  let removedBytes = 0;
  let failedFiles = 0;
  if (Platform.OS !== 'web') {
    for (const dir of [cacheDirectory(), legacyDirectory()]) {
      if (!dir.exists) continue;
      // No awaits: retain/release/ensure cannot interleave between the guard and deletion.
      // Native downloads continue independently and are protected by pending.
      for (const file of dir.list()) {
        if (!(file instanceof File)) continue;
        const key = fileKey(file);
        if (key === null || readers.has(key) || pending.has(key)) continue;
        try {
          const bytes = file.size ?? 0;
          file.delete();
          removedBytes += bytes;
        } catch { failedFiles++; }
      }
    }
  }
  // Re-read disk state; a failed cleanup must not report an empty cache.
  return { removedBytes, failedFiles, usage: getModelCacheUsage() };
}

// Call before loading; release when the viewer/reader no longer needs the file.
export function retainLocalModel(slug: string, version: number): () => void {
  if (Platform.OS === 'web') return () => {};
  const key = modelKey(slug, version);
  readers.set(key, (readers.get(key) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (readers.get(key) ?? 1) - 1;
    if (count > 0) readers.set(key, count);
    else readers.delete(key);
  };
}

export function ensureLocalModel(slug: string, remoteUrl: string, updatedAt: number): Promise<string> {
  if (Platform.OS === 'web') return Promise.resolve(remoteUrl);
  const key = modelKey(slug, updatedAt);
  const inFlight = pending.get(key);
  if (inFlight) { recordSharedModelRequest(); return inFlight; }
  const startedAt = modelMeasurementNow();
  let downloadMeasured = false;
  const task = (async () => {
    const dir = cacheDirectory();
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, `${key}.glb`);
    if (!validGlb(file)) {
      const oldFile = new File(legacyDirectory(), `${key}.glb`);
      if (validGlb(oldFile)) {
        if (file.exists) file.delete();
        await oldFile.move(file);
      }
    }
    if (!validGlb(file)) {
      if (file.exists) file.delete();
      const partial = new File(dir, `${key}.part`);
      downloadMeasured = true;
      const finishDownload = startModelTiming('download', startedAt);
      try {
        const sources = modelDownloadSources(remoteUrl, {
          enabled: process.env.EXPO_PUBLIC_R2_MODELS_ENABLED,
          convexUrl: process.env.EXPO_PUBLIC_CONVEX_URL,
          r2BaseUrl: process.env.EXPO_PUBLIC_R2_MODEL_BASE_URL,
          storageIds: process.env.EXPO_PUBLIC_R2_MODEL_STORAGE_IDS,
          objectMap: process.env.EXPO_PUBLIC_R2_MODEL_OBJECT_MAP,
        });
        for (let index = 0; index < sources.length; index++) {
          try {
            await File.downloadFileAsync(sources[index], partial, { idempotent: true });
            if (!validGlb(partial)) throw new Error('Invalid or incomplete model download');
            break;
          } catch (error) {
            if (partial.exists) partial.delete();
            if (index === sources.length - 1) throw error;
          }
        }
        await partial.move(file);
        finishDownload('success', file.size);
      } catch (error) {
        finishDownload('error');
        try { if (partial.exists) partial.delete(); } catch { /* retry on next load */ }
        throw error;
      }
    } else {
      startModelTiming('cache', startedAt)('success');
    }
    return file.uri;
  })().catch(error => {
    if (!downloadMeasured) recordModelPreparationError();
    throw error;
  });
  pending.set(key, task);
  // Only deduplicate downloads. Completed promises must not pin every visited model.
  void task.finally(() => {
    pending.delete(key);
  }).catch(() => {});
  return task;
}

// Check the GLB container header without materializing the model in JS memory.
function validGlb(file: File): boolean {
  if (!file.exists || file.size < 12) return false;
  try {
    const handle = file.open(FileMode.ReadOnly);
    try {
      const bytes = handle.readBytes(12);
      if (bytes.length !== 12) return false;
      const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return header.getUint32(0, true) === 0x46546c67
        && header.getUint32(4, true) === 2 && header.getUint32(8, true) === file.size;
    } finally { handle.close(); }
  } catch { return false; }
}
