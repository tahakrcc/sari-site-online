import type { Id } from '../../../convex/_generated/dataModel';

export async function uploadBlobWithTimeout(uploadUrl: string, blob: Blob, contentType: string, timeoutMs = 30_000): Promise<Id<'_storage'>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': contentType }, body: blob, signal: controller.signal });
    if (!response.ok) throw new Error(`Dosya yüklenemedi (HTTP ${response.status}).`);
    const payload = await response.json() as unknown;
    if (!payload || typeof payload !== 'object' || !('storageId' in payload) || typeof payload.storageId !== 'string') {
      throw new Error('Depolama kimliği alınamadı.');
    }
    return payload.storageId as Id<'_storage'>;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Dosya yükleme zaman aşımına uğradı. Bağlantınızı kontrol edip yeniden deneyin.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
