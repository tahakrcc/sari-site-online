import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
const s = vi.hoisted(() => ({ acquire: vi.fn(), read: vi.fn(), size: 23_000_000, release: vi.fn() }));
vi.mock('./modelFileSource', () => ({ acquireModelFile: s.acquire }));
vi.mock('expo-file-system', () => ({ File: class { get size() { return s.size; } } }));
vi.mock('expo-file-system/legacy', () => ({ readAsStringAsync: s.read, EncodingType: { Base64: 'base64' } }));
import { createModelBridge, modelBridgeScript, MODEL_CHUNK_BYTES } from './modelWebViewBridge';
const url = 'https://example.com/model.glb';
const request = (id = '1', offset = 0, source = url) => 'MODEL_CACHE:' + JSON.stringify({ id, url: source, offset });
beforeEach(() => {
  s.size = 23_000_000; s.release.mockReset(); s.acquire.mockReset().mockResolvedValue({ uri: 'file:///cache/car.glb', release: s.release });
  s.read.mockReset().mockImplementation(async (_uri, options) => Buffer.alloc(options.length, 42).toString('base64'));
});
afterEach(() => vi.useRealTimers());
it('streams a 23 MB model in bounded chunks, pins it until unmount and does not reacquire on repeat', async () => {
  const send = vi.fn(); const bridge = createModelBridge(() => [url], send);
  for (let offset = 0; offset < s.size; offset += MODEL_CHUNK_BYTES) await bridge.receive(request('1', offset));
  expect(s.acquire).toHaveBeenCalledTimes(1);
  expect(s.read.mock.calls.every(([, opts]) => opts.length <= MODEL_CHUNK_BYTES)).toBe(true);
  expect(send.mock.lastCall![0]).toContain('"done":true');
  expect(s.release).not.toHaveBeenCalled();
  await bridge.receive(request('2'));
  expect(s.acquire).toHaveBeenCalledTimes(1);
  bridge.dispose(); bridge.dispose(); expect(s.release).toHaveBeenCalledTimes(1);
});
it('releases late acquisitions without reading or injecting after unmount', async () => {
  let resolve!: (value: unknown) => void; s.acquire.mockReturnValue(new Promise(r => { resolve = r; }));
  const send = vi.fn(); const bridge = createModelBridge(() => [url], send);
  const loading = bridge.receive(request()); bridge.dispose();
  resolve({ uri: 'file:///cache/car.glb', release: s.release }); await loading;
  expect(s.release).toHaveBeenCalledOnce(); expect(s.read).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
});
it('rejects arbitrary local files, unknown URLs, invalid offsets and malformed messages', async () => {
  const send = vi.fn(); const bridge = createModelBridge(() => [url], send);
  await bridge.receive(request('1', 0, 'file:///private/secret'));
  await bridge.receive(request('2', -1)); await bridge.receive(request('3', 2));
  await bridge.receive('MODEL_CACHE:null'); await bridge.receive('MODEL_CACHE:{');
  expect(s.acquire).not.toHaveBeenCalled(); expect(send).toHaveBeenCalledTimes(3); bridge.dispose();
});
it('releases removed district models and clears stalled stream timers', async () => {
  vi.useFakeTimers(); let urls = [url]; const bridge = createModelBridge(() => urls, vi.fn());
  await bridge.receive(request()); expect(vi.getTimerCount()).toBe(1);
  urls = []; bridge.syncAllowed(); expect(s.release).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0); bridge.dispose();
});
it('reconstructs actual bytes in the browser and does not fetch the remote model', async () => {
  s.size = MODEL_CHUNK_BYTES + 17;
  const remote = vi.fn(); const window: any = { fetch: remote, __cachedModelUrls: [url] };
  let bridge: ReturnType<typeof createModelBridge>;
  const context = { window, setTimeout, clearTimeout, Map, Uint8Array, Response, Blob, atob };
  window.ReactNativeWebView = { postMessage: (message: string) => void bridge.receive(message) };
  bridge = createModelBridge(() => [url], script => runInNewContext(script, context));
  runInNewContext(modelBridgeScript.replace(/^<script>|<\/script>$/g, ''), context);
  const response = await window.fetch(new Request(url));
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(bytes.length).toBe(s.size); expect(bytes.every(value => value === 42)).toBe(true);
  expect(remote).not.toHaveBeenCalled(); expect(s.read).toHaveBeenCalledTimes(2);
  await window.fetch('https://example.com/texture.png'); expect(remote).toHaveBeenCalledOnce(); bridge.dispose();
});
it('returns load errors to the viewer so its retry UI remains usable', async () => {
  s.acquire.mockRejectedValue(new Error('offline')); const send = vi.fn(); const bridge = createModelBridge(() => [url], send);
  await bridge.receive(request()); expect(send.mock.lastCall![0]).toContain('error');
  bridge.dispose();
});
it('aborting the browser request rejects it and releases its eventual native acquisition', async () => {
  let resolve!: (source: unknown) => void; s.acquire.mockReturnValue(new Promise(r => { resolve = r; }));
  const window: any = { fetch: vi.fn(), __cachedModelUrls: [url] };
  let bridge: ReturnType<typeof createModelBridge>;
  const context = { window, setTimeout, clearTimeout, Map, Uint8Array, Response, Blob, atob };
  window.ReactNativeWebView = { postMessage: (message: string) => void bridge.receive(message) };
  bridge = createModelBridge(() => [url], script => runInNewContext(script, context));
  runInNewContext(modelBridgeScript.replace(/^<script>|<\/script>$/g, ''), context);
  const controller = new AbortController();
  const loading = window.fetch(url, { signal: controller.signal }); controller.abort();
  await expect(loading).rejects.toThrow('cancelled');
  resolve({ uri: 'file:///cache/car.glb', release: s.release }); await Promise.resolve();
  expect(s.release).toHaveBeenCalledOnce(); expect(s.read).not.toHaveBeenCalled(); bridge.dispose();
});
