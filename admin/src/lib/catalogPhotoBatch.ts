export async function loadAllPhotoModels<T extends { id: string }>(
  loadPage: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>,
  stopped: () => boolean,
  onProgress: (count: number) => void,
): Promise<T[]> {
  const models = new Map<string, T>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  while (!stopped()) {
    const result = await loadPage(cursor);
    for (const model of result.page) models.set(model.id, model);
    onProgress(models.size);
    if (result.isDone) return [...models.values()];
    if (!result.continueCursor || cursors.has(result.continueCursor)) throw new Error('Katalog sayfaları yüklenemedi; çekim başlatılmadı.');
    cursor = result.continueCursor;
    cursors.add(cursor);
  }
  return [];
}

// The existing photos are replaced only after all four uploads and validations succeed.
export async function capturePhotoSet<T>(
  angles: readonly string[],
  capture: (angle: string) => Promise<T>,
  commit: (photos: T[]) => Promise<unknown>,
  stopped: () => boolean,
  progress: (done: number) => void,
) {
  const photos: T[] = [];
  for (const angle of angles) {
    if (stopped()) throw new Error('Çekim durduruldu.');
    photos.push(await capture(angle));
    progress(photos.length);
  }
  if (stopped()) throw new Error('Çekim durduruldu.');
  await commit(photos);
}
