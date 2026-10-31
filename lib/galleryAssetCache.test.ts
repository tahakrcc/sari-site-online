import { createHash } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), download: vi.fn(), bundled: vi.fn() }));
vi.mock('./galleryBundledAssets', () => ({ bundledGalleryResource: s.bundled }));
vi.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'sha256' }, digest: async (_: string, bytes: Uint8Array) => { const hash = createHash('sha256').update(bytes).digest(); return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength); } }));
vi.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(root: string) { this.uri = root === 'legacy' ? 'file:///legacy-gallery' : 'file:///gallery'; }
    get exists() { return this.uri === 'file:///gallery' || [...s.files.keys()].some(uri => uri.startsWith(this.uri + '/')); }
    create() {}
    list() { return [...s.files.keys()].filter(uri => uri.startsWith(this.uri + '/')).map(uri => new File(uri)); }
  }
  class File {
    uri: string;
    constructor(base: string | Directory, name?: string) { this.uri = typeof base === 'string' ? base : base.uri + '/' + name; }
    get name() { return this.uri.split('/').pop()!; }
    get exists() { return s.files.has(this.uri); }
    get size() { return s.files.get(this.uri)?.length ?? 0; }
    get modificationTime() { return 0; }
    async bytes() { return s.files.get(this.uri)!; }
    delete() { s.files.delete(this.uri); }
    move(file: File) { s.files.set(file.uri, s.files.get(this.uri)!); this.delete(); this.uri = file.uri; }
    async copy(file: File) { s.files.set(file.uri, s.files.get(this.uri)!); }
    static async downloadFileAsync(url: string, file: File) { s.files.set(file.uri, await s.download(url)); }
  }
  return { Directory, File, Paths: { cache: 'legacy', document: 'document' } };
});
import { acquireGalleryResource, clearUnusedGalleryCache, getGalleryCacheUsage } from './galleryAssetCache';
const bytes = new Uint8Array([1, 2, 3]);
const spec = { url: 'https://models.example.com/a.bin', bytes: 3, sha256: createHash('sha256').update(bytes).digest('hex') };
beforeEach(() => { s.files.clear(); s.download.mockReset().mockResolvedValue(bytes); s.bundled.mockReset().mockResolvedValue(null); });
it('uses the packaged building while offline without a CDN download', async () => {
  s.files.set('file:///bundle/building.bin', bytes);
  s.bundled.mockResolvedValue('file:///bundle/building.bin');
  s.download.mockRejectedValue(new Error('offline'));
  const asset = await acquireGalleryResource(spec);
  expect(asset.uri).toBe(`file:///gallery/${spec.sha256}.asset`);
  asset.release();
  expect(s.download).not.toHaveBeenCalled();
  expect(s.files.has(asset.uri)).toBe(true);
  s.files.delete('file:///bundle/building.bin');
  const reopened = await acquireGalleryResource(spec);
  expect(reopened.uri).toBe(asset.uri);
  reopened.release();
});
it('does not accept a corrupted packaged resource or silently download it', async () => {
  s.files.set('file:///bundle/broken.bin', new Uint8Array([9, 9, 9]));
  s.bundled.mockResolvedValue('file:///bundle/broken.bin');
  await expect(acquireGalleryResource(spec)).rejects.toThrow('checksum mismatch');
  expect(s.download).not.toHaveBeenCalled();
});
it('deduplicates concurrent downloads and reuses a verified warm file', async () => {
  const [a, b] = await Promise.all([acquireGalleryResource(spec), acquireGalleryResource(spec)]);
  expect(a.uri).toBe(b.uri); expect(s.download).toHaveBeenCalledTimes(1);
  a.release(); b.release();
  const c = await acquireGalleryResource(spec); c.release();
  expect(s.download).toHaveBeenCalledTimes(1);
  expect(s.files.has(a.uri)).toBe(true);
});
it('moves an older cache file to persistent storage and clears it only on request', async () => {
  s.files.set(`file:///legacy-gallery/${spec.sha256}.asset`, bytes);
  const asset = await acquireGalleryResource(spec);
  expect(asset.uri).toBe(`file:///gallery/${spec.sha256}.asset`);
  expect(s.download).not.toHaveBeenCalled();
  asset.release();
  expect(getGalleryCacheUsage().bytes).toBe(3);
  expect(clearUnusedGalleryCache().removedBytes).toBe(3);
  expect(s.files.has(asset.uri)).toBe(false);
});
it('repairs a corrupted cache file and rejects a corrupt download', async () => {
  const a = await acquireGalleryResource(spec); a.release(); s.files.set(a.uri, new Uint8Array([3, 2, 1]));
  const b = await acquireGalleryResource(spec); b.release(); expect(s.download).toHaveBeenCalledTimes(2);
  s.files.clear(); s.download.mockResolvedValue(new Uint8Array([0, 0, 0]));
  await expect(acquireGalleryResource(spec)).rejects.toThrow('checksum');
  expect(s.files.size).toBe(0);
});
it('rejects unsafe URLs and over-budget resources before download', async () => {
  await expect(acquireGalleryResource({ ...spec, url: 'file:///private' })).rejects.toThrow();
  await expect(acquireGalleryResource({ ...spec, bytes: 9 * 1024 * 1024 })).rejects.toThrow();
  expect(s.download).not.toHaveBeenCalled();
});
