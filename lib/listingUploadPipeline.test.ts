import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListingUploadPipeline } from './listingUploadPipeline';
import { parallelMap } from './parallelMap';

afterEach(() => vi.useRealTimers());
describe('bounded listing photo pipeline', () => {
  it('reports background failure, retry and readiness, and starts publish at the ready count', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('stored');
    const pipeline = new ListingUploadPipeline({ prepare: async (uri) => ({ uri, contentType: 'image/jpeg' }), upload });
    const states: string[] = [];
    const unsubscribe = pipeline.subscribe(() => states.push(pipeline.status('a')));
    expect(pipeline.status('a')).toBe('waiting');
    await expect(pipeline.preload(['a'])).rejects.toThrow('offline');
    await pipeline.preload(['a']);
    expect(states).toEqual(['uploading', 'error', 'uploading', 'ready']);
    const progress = vi.fn();
    await pipeline.publish(['a'], progress);
    expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
    expect(upload).toHaveBeenCalledTimes(2);
    unsubscribe();
    pipeline.clearUploaded();
    expect(states).toHaveLength(4);
    expect(pipeline.status('a')).toBe('waiting');
  });

  it('joins background uploads at publish without sending the same photo twice', async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    let active = 0; let peak = 0;
    const upload = vi.fn(async ({ uri }: { uri: string }) => {
      peak = Math.max(peak, ++active);
      await gate;
      active--;
      return `storage-${uri}`;
    });
    const pipeline = new ListingUploadPipeline({
      prepare: async (uri) => ({ uri, contentType: 'image/jpeg' }), upload,
    });
    const firstCapture = pipeline.preload(['a']);
    const nextCapture = pipeline.preload(['a', 'b', 'c']);
    const published = pipeline.publish(['c', 'a'], () => {});
    await Promise.resolve(); await Promise.resolve();
    expect(upload).toHaveBeenCalledTimes(2);
    finish();
    expect(await published).toEqual(['storage-c', 'storage-a']);
    await Promise.all([firstCapture, nextCapture]);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(peak).toBe(2);
  });

  it('retries a failed background upload at publish and keeps successful photos', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('stored');
    const pipeline = new ListingUploadPipeline({
      prepare: async (uri) => ({ uri, contentType: 'image/jpeg' }), upload,
    });
    await expect(pipeline.preload(['a'])).rejects.toThrow('offline');
    await pipeline.preload(['b']);
    expect(await pipeline.publish(['b', 'a'], () => {})).toEqual(['stored', 'stored']);
    expect(upload).toHaveBeenCalledTimes(3);
  });

  it('keeps ordering and limits in-flight work to two', async () => {
    let active = 0; let peak = 0;
    const result = await parallelMap([1, 2, 3, 4], 2, async (value) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return value * 2;
    });
    expect(result).toEqual([2, 4, 6, 8]);
    expect(peak).toBe(2);
  });

  it('drains workers before allowing retry and does not start more after failure', async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const calls: number[] = [];
    let settled = false;
    const pending = parallelMap([0, 1, 2], 2, async (value) => {
      calls.push(value);
      if (value === 0) throw new Error('offline');
      await gate;
      return value;
    }).catch((error) => { settled = true; return error; });
    await Promise.resolve(); await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    expect((await pending).message).toBe('offline');
    expect(calls).toEqual([0, 1]);
  });

  it('warms locally, reuses verified successes and retries only failed images', async () => {
    const prepare = vi.fn(async (uri: string) => ({ uri, contentType: 'image/jpeg' }));
    let fail = true;
    const upload = vi.fn(async ({ uri }: { uri: string }) => {
      if (uri === 'b' && fail) throw new Error('offline');
      return `storage-${uri}`;
    });
    const pipeline = new ListingUploadPipeline({ prepare, upload });
    await pipeline.warm(['a', 'b']);
    expect(upload).not.toHaveBeenCalled();
    await expect(pipeline.publish(['a', 'b'], () => {})).rejects.toThrow('offline');
    fail = false;
    const progress = vi.fn();
    expect(await pipeline.publish(['a', 'b'], progress)).toEqual(['storage-a', 'storage-b']);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls.map(([value]) => value.uri)).toEqual(['a', 'b', 'b']);
    expect(progress).toHaveBeenLastCalledWith(2, 2);
  });

  it('expires verified uploads, retries failed preparation and isolates drafts', async () => {
    vi.useFakeTimers();
    const prepare = vi.fn().mockRejectedValueOnce(new Error('prepare')).mockImplementation(async (uri: string) => ({ uri, contentType: 'image/jpeg' }));
    const upload = vi.fn(async () => 'id');
    const pipeline = new ListingUploadPipeline({ prepare, upload });
    await expect(pipeline.warm(['a'])).rejects.toThrow('prepare');
    await pipeline.publish(['a'], () => {});
    vi.advanceTimersByTime(11 * 60_000);
    await pipeline.publish(['a'], () => {});
    expect(upload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(23 * 60 * 60_000);
    await pipeline.publish(['a'], () => {});
    await new ListingUploadPipeline({ prepare, upload }).publish(['a'], () => {});
    expect(upload).toHaveBeenCalledTimes(3);
  });
});

it('bounds 1000 sequential uploads and drops prepared results on clear', async () => {
  const pipeline = new ListingUploadPipeline({ prepare: async (uri) => ({ uri, contentType: 'image/jpeg' }), upload: async () => 'id' });
  for (let i = 0; i < 1000; i++) await pipeline.publish([`photo-${i}`], () => {});
  expect((pipeline as any).prepared.size).toBeLessThanOrEqual(32);
  expect((pipeline as any).verified.size).toBeLessThanOrEqual(32);
  expect(pipeline.status('photo-999')).toBe('ready');
  pipeline.clearUploaded();
  expect((pipeline as any).prepared.size).toBe(0);
  expect((pipeline as any).verified.size).toBe(0);
});

it('bounds failures without losing the latest retry', async () => {
  const upload = vi.fn().mockRejectedValue(new Error('offline'));
  const pipeline = new ListingUploadPipeline({ prepare: async (uri) => ({ uri, contentType: 'image/jpeg' }), upload });
  for (let i = 0; i < 1000; i++) await pipeline.preload([`photo-${i}`]).catch(() => {});
  expect((pipeline as any).failures.size).toBeLessThanOrEqual(32);
  expect((pipeline as any).prepared.size).toBeLessThanOrEqual(32);
  upload.mockResolvedValue('recovered');
  expect(await pipeline.publish(['photo-999'], () => {})).toEqual(['recovered']);
});

it('releases a removed photo after its active upload settles', async () => {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const pipeline = new ListingUploadPipeline({ prepare: async uri => ({ uri, contentType: 'image/jpeg' }), upload: async () => { await gate; return 'id'; } });
  pipeline.retain(['a']);
  const pending = pipeline.publish(['a'], () => {});
  pipeline.retain([]);
  finish();
  expect(await pending).toEqual(['id']);
  expect((pipeline as any).prepared.size).toBe(0);
  expect((pipeline as any).verified.size).toBe(0);
  expect((pipeline as any).uploading.size).toBe(0);
});
