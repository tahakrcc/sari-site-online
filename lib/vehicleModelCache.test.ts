import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ files: new Map<string, number>(), downloads: 0, fail: false, invalid: false, platform: 'ios', downloadWait: null as Promise<void> | null, deleteFails: new Set<string>(), listFails: false, directoryExists: true, urls: [] as string[], failCdn: false, corruptCdn: false, corrupt: new Set<string>() }));
vi.mock('react-native', () => ({ Platform: { get OS() { return state.platform; } } }));
vi.mock('expo-file-system', () => {
  class File {
    name: string;
    private key: string;
    constructor(dir: Directory, name: string) { this.name = name; this.key = dir.root === 'legacy' ? `legacy/${name}` : name; }
    get exists() { return state.files.has(this.key); }
    get size() { return state.files.get(this.key) ?? 0; }
    get uri() { return `file:///${this.key}`; }
    modificationTime = 1;
    open() {
      const bytes = new Uint8Array(12); const view = new DataView(bytes.buffer);
      view.setUint32(0, (state.invalid || state.corrupt.has(this.name)) ? 0 : 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, this.size, true);
      return { readBytes: () => bytes, close: () => {} };
    }
    async move(destination: File) { state.files.set(destination.key, this.size); state.files.delete(this.key); state.corrupt.delete(this.key); }
    delete() { if (state.deleteFails.has(this.key)) throw new Error('disk'); state.files.delete(this.key); state.corrupt.delete(this.key); }
    static async downloadFileAsync(_url: string, file: File) {
      state.downloads++; state.urls.push(_url);
      state.files.set(file.key, 100 * 1024 * 1024);
      if (state.downloadWait) await state.downloadWait;
      if (state.corruptCdn && _url.startsWith('https://models.example.com')) state.corrupt.add(file.name);
      if (state.fail || (state.failCdn && _url.startsWith('https://models.example.com'))) throw new Error('network');
      return file;
    }
  }
  class Directory {
    root: string;
    constructor(root: string) { this.root = root; }
    get exists() { return state.directoryExists && (this.root !== 'legacy' || [...state.files.keys()].some(key => key.startsWith('legacy/'))); }
    create() {}
    list() { if (state.listFails) throw new Error('disk'); return [...state.files.keys()].filter(key => this.root === 'legacy' ? key.startsWith('legacy/') : !key.startsWith('legacy/')).map(key => new File(this, key.replace(/^legacy\//, ''))); }
  }
  return { File, FileMode: { ReadOnly: 0 }, Directory, Paths: { cache: 'legacy', document: 'document' } };
});
beforeEach(() => { vi.resetModules(); state.files.clear(); state.downloads = 0; state.fail = false; state.invalid = false; state.platform = 'ios'; state.downloadWait = null; state.deleteFails.clear(); state.listFails = false; state.directoryExists = true; state.urls = []; state.failCdn = false; state.corruptCdn = false; state.corrupt.clear(); });
afterEach(() => vi.unstubAllEnvs());

const pilotId = '4aee56c4-c2b9-45f1-be87-3052831d2327';
const pilotKey = 'models/chevrol-corvet-c7-1024.glb';
const pilotUrl = `https://example.convex.cloud/api/storage/${pilotId}?ext=.glb`;
function enableR2() {
  vi.stubEnv('EXPO_PUBLIC_R2_MODELS_ENABLED', 'true');
  vi.stubEnv('EXPO_PUBLIC_CONVEX_URL', 'https://example.convex.cloud');
  vi.stubEnv('EXPO_PUBLIC_R2_MODEL_BASE_URL', 'https://models.example.com');
  vi.stubEnv('EXPO_PUBLIC_R2_MODEL_OBJECT_MAP', JSON.stringify({ [pilotId]: pilotKey }));
}

it.each(['ios', 'android'])('uses R2 once and reuses the same cache after rollback on %s', async platform => {
  state.platform = platform; enableR2();
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await Promise.all([ensureLocalModel('pilot', pilotUrl, 1), ensureLocalModel('pilot', pilotUrl, 1)]);
  expect(state.urls).toEqual([`https://models.example.com/${pilotKey}`]);
  vi.stubEnv('EXPO_PUBLIC_R2_MODELS_ENABLED', 'false');
  await ensureLocalModel('pilot', pilotUrl, 1);
  expect(state.downloads).toBe(1);
});

it.each(['ios', 'android'])('falls back after CDN failure or corrupt content on %s', async platform => {
  state.platform = platform; enableR2();
  const { ensureLocalModel, clearUnusedModelCache } = await import('./vehicleModelCache');
  for (const corrupt of [false, true]) {
    state.failCdn = !corrupt; state.corruptCdn = corrupt; state.urls = [];
    await expect(ensureLocalModel('pilot', pilotUrl, 1)).resolves.toBe('file:///pilot-1.glb');
    expect(state.urls).toEqual([`https://models.example.com/${pilotKey}`, pilotUrl]);
    expect(state.files.has('pilot-1.part')).toBe(false);
    clearUnusedModelCache();
  }
});

it.each(['ios', 'android'])('cleans up when both sources fail and can retry on %s', async platform => {
  state.platform = platform; enableR2(); state.fail = true;
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await expect(ensureLocalModel('pilot', pilotUrl, 1)).rejects.toThrow('network');
  expect(state.files.size).toBe(0);
  state.fail = false;
  await expect(ensureLocalModel('pilot', pilotUrl, 1)).resolves.toBe('file:///pilot-1.glb');
});
it('deduplicates concurrent downloads but reloads a file removed by the OS', async () => {
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await Promise.all([ensureLocalModel('a', 'url', 1), ensureLocalModel('a', 'url', 1)]);
  expect(state.downloads).toBe(1);
  state.files.clear();
  await ensureLocalModel('a', 'url', 1);
  expect(state.downloads).toBe(2);
});
it.each(['ios', 'android'])('keeps downloaded models after viewers release on %s', async platform => {
  state.platform = platform;
  const { ensureLocalModel, retainLocalModel } = await import('./vehicleModelCache');
  const releaseA = retainLocalModel('a', 1);
  const secondA = retainLocalModel('a', 1);
  const releaseB = retainLocalModel('b', 1);
  const releaseC = retainLocalModel('c', 1);
  const extraReleases = ['d', 'e', 'f'].map(slug => retainLocalModel(slug, 1));
  for (const slug of ['a', 'b', 'c', 'd', 'e']) await ensureLocalModel(slug, 'url', 1);
  expect(state.files.size).toBe(5);
  await ensureLocalModel('f', 'url', 1);
  expect(state.files.size).toBe(6);
  releaseA();
  expect(state.files.has('a-1.glb')).toBe(true);
  secondA();
  expect(state.files.has('a-1.glb')).toBe(true);
  expect(state.files.size).toBe(6);
  releaseB(); releaseC();
  extraReleases.forEach(release => release());
});
it('removes partial downloads and allows retries', async () => {
  const { ensureLocalModel } = await import('./vehicleModelCache');
  state.fail = true;
  await expect(ensureLocalModel('a', 'url', 1)).rejects.toThrow('network');
  expect(state.files.size).toBe(0);
  state.fail = false;
  await ensureLocalModel('a', 'url', 1);
  expect(state.downloads).toBe(2);
});

it('uses a different file when the server model version changes', async () => {
  const { ensureLocalModel } = await import('./vehicleModelCache');
  expect(await ensureLocalModel('a', 'url', 1)).toBe('file:///a-1.glb');
  expect(await ensureLocalModel('a', 'url', 2)).toBe('file:///a-2.glb');
  expect(state.downloads).toBe(2);
});

it('moves a valid old cache file to persistent storage without downloading', async () => {
  const { ensureLocalModel } = await import('./vehicleModelCache');
  state.files.set('legacy/old-1.glb', 100);
  expect(await ensureLocalModel('old', 'url', 1)).toBe('file:///old-1.glb');
  expect(state.downloads).toBe(0);
  expect(state.files.has('old-1.glb')).toBe(true);
  expect(state.files.has('legacy/old-1.glb')).toBe(false);
});

it.each(['ios', 'android'])('reuses valid cached files and redownloads corrupt files on %s', async platform => {
  state.platform = platform;
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await ensureLocalModel('a', 'url', 1);
  await ensureLocalModel('a', 'url', 1);
  expect(state.downloads).toBe(1);
  state.invalid = true;
  await expect(ensureLocalModel('a', 'url', 1)).rejects.toThrow('Invalid');
  expect(state.files.has('a-1.glb')).toBe(false);
  expect(state.files.has('a-1.part')).toBe(false);
  state.invalid = false;
  await ensureLocalModel('a', 'url', 1);
  expect(state.downloads).toBe(3);
});
it('does not mistake a previous process partial file for a completed download', async () => {
  state.files.set('a-1.part', 100);
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await ensureLocalModel('a', 'url', 1);
  expect(state.downloads).toBe(1); expect(state.files.has('a-1.part')).toBe(false);
});

it.each(['ios', 'android'])('measures one download, one shared request, a cache hit and a failed retry on %s', async platform => {
  state.platform = platform;
  const { resetModelLoadMetrics, modelLoadMetricsSnapshot } = await import('./modelLoadMetrics');
  resetModelLoadMetrics();
  const { ensureLocalModel } = await import('./vehicleModelCache');
  await Promise.all([ensureLocalModel('metrics', 'url', 1), ensureLocalModel('metrics', 'url', 1)]);
  await ensureLocalModel('metrics', 'url', 1);
  state.fail = true;
  await expect(ensureLocalModel('failed', 'url', 1)).rejects.toThrow('network');
  const s = modelLoadMetricsSnapshot();
  expect(s.download).toMatchObject({ started: 2, succeeded: 1, failed: 1, bytes: 100 * 1024 * 1024 });
  expect(s.sharedRequests).toBe(1); expect(s.cache.succeeded).toBe(1);
  expect(s.preparationErrors).toBe(0);
});

it.each(['ios', 'android'])('clears idle models and stale partials but preserves active readers on %s', async platform => {
  state.platform = platform;
  const { clearUnusedModelCache, getModelCacheUsage, retainLocalModel, ensureLocalModel } = await import('./vehicleModelCache');
  state.files.set('active-1.glb', 100);
  state.files.set('idle-1.glb', 200);
  state.files.set('old-1.part', 50);
  state.files.set('unrelated.txt', 10);
  const release = retainLocalModel('active', 1);
  const releaseSecond = retainLocalModel('active', 1);
  expect(getModelCacheUsage()).toMatchObject({ bytes: 360, protectedBytes: 100, downloading: 0 });
  expect(clearUnusedModelCache()).toMatchObject({ removedBytes: 250, failedFiles: 0, usage: { bytes: 110 } });
  expect(state.files.has('unrelated.txt')).toBe(true);
  release();
  expect(clearUnusedModelCache().removedBytes).toBe(0);
  await ensureLocalModel('active', 'url', 1);
  expect(state.downloads).toBe(0);
  releaseSecond();
  expect(clearUnusedModelCache().removedBytes).toBe(100);
  await ensureLocalModel('active', 'url', 1);
  expect(state.downloads).toBe(1);
});

it.each(['ios', 'android'])('does not delete an in-flight download and allows it to finish on %s', async platform => {
  state.platform = platform;
  let finish!: () => void;
  state.downloadWait = new Promise<void>(resolve => { finish = resolve; });
  const { clearUnusedModelCache, getModelCacheUsage, ensureLocalModel, retainLocalModel } = await import('./vehicleModelCache');
  const release = retainLocalModel('loading', 1);
  const first = ensureLocalModel('loading', 'url', 1);
  const second = ensureLocalModel('loading', 'url', 1);
  expect(getModelCacheUsage()).toMatchObject({ bytes: 100 * 1024 * 1024, downloading: 1 });
  expect(clearUnusedModelCache().removedBytes).toBe(0);
  expect(state.files.has('loading-1.part')).toBe(true);
  finish();
  await expect(first).resolves.toBe('file:///loading-1.glb');
  await expect(second).resolves.toBe('file:///loading-1.glb');
  expect(state.downloads).toBe(1);
  expect(clearUnusedModelCache().removedBytes).toBe(0);
  release();
  expect(clearUnusedModelCache().removedBytes).toBe(100 * 1024 * 1024);
});

it.each(['ios', 'android'])('reports failed deletion and actual remaining bytes on %s', async platform => {
  state.platform = platform;
  const { clearUnusedModelCache, getModelCacheUsage } = await import('./vehicleModelCache');
  state.files.set('blocked-1.glb', 100);
  state.files.set('idle-1.glb', 200);
  state.deleteFails.add('blocked-1.glb');
  expect(clearUnusedModelCache()).toMatchObject({ removedBytes: 200, failedFiles: 1, usage: { bytes: 100 } });
  state.listFails = true;
  expect(() => getModelCacheUsage()).toThrow('disk');
  expect(() => clearUnusedModelCache()).toThrow('disk');
  state.listFails = false;
  state.deleteFails.clear();
  expect(clearUnusedModelCache()).toMatchObject({ removedBytes: 100, failedFiles: 0, usage: { bytes: 0 } });
});

it.each(['ios', 'android'])('protects pending downloads even after the last viewer closes on %s', async platform => {
  state.platform = platform;
  let finish!: () => void;
  state.downloadWait = new Promise<void>(resolve => { finish = resolve; });
  const { clearUnusedModelCache, ensureLocalModel, retainLocalModel } = await import('./vehicleModelCache');
  const release = retainLocalModel('closing', 1);
  const download = ensureLocalModel('closing', 'url', 1);
  release();
  expect(clearUnusedModelCache().removedBytes).toBe(0);
  expect(state.files.has('closing-1.part')).toBe(true);
  finish();
  await expect(download).resolves.toBe('file:///closing-1.glb');
  expect(clearUnusedModelCache().removedBytes).toBe(100 * 1024 * 1024);
});

it.each(['ios', 'android', 'web'])('handles missing cache and unsupported web without deletion on %s', async platform => {
  state.platform = platform;
  state.directoryExists = false;
  const { clearUnusedModelCache, getModelCacheUsage } = await import('./vehicleModelCache');
  expect(getModelCacheUsage().bytes).toBe(0);
  expect(clearUnusedModelCache()).toMatchObject({ removedBytes: 0, failedFiles: 0 });
  state.directoryExists = true;
  if (platform === 'web') {
    state.files.set('keep-1.glb', 100);
    expect(clearUnusedModelCache().removedBytes).toBe(0);
    expect(state.files.has('keep-1.glb')).toBe(true);
  }
});
